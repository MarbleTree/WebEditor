// @vitest-environment jsdom
// WE-M1.4-P.4.2b-R3 Phase A: the passive native-IME recorder.
//
// Directive --3 asks for a recorder that can be run against a real operating-system IME, and for proof that the recorder
// does not itself change what that IME does. The second half is the harder requirement, so it is asserted here rather
// than assumed: the same editing sequence is run twice, once with the recorder armed and once without, and the editing
// layer's own counters, the requests that reached the transaction path and the committed text have to be identical.
//
// As in `composition.test.ts`, these are synthetic events. They prove the recorder's segmentation, its bounds and its
// non-interference; they are explicitly not evidence about a Windows IME, which stays the manual acceptance procedure.

import { describe, test, expect, afterEach } from 'vitest';
import { ImeDiagnostics } from '../src/index';
import type { ImeProbe } from '../src/index';
import { EditingHost } from '../src/index';
import type { EditingContext } from '../src/index';
import type { CaretOwnership, CanonicalSelection } from '../src/selection';
import type { TransactionOutcome, TransactionRequest } from '../src/session';
import type { EngineModule } from '../src/engine';
import type { Snapshot } from '../../src/snapshot/snapshot';

const SNAPSHOT_ID = 'snap-1';
const BLOCK_PATH = [{ container: 'sections', index: 0 }, { container: 'blocks', index: 0 }];

function caretAt(offset: number) {
    return { container: { snapshotId: SNAPSHOT_ID, path: BLOCK_PATH }, offset, affinity: 'downstream' };
}

function selectionAt(snapshotGeneration: number, projectionGeneration: number,
    anchorOffset: number, focusOffset: number): CanonicalSelection {
    return {
        snapshotGeneration,
        projectionGeneration,
        anchor: caretAt(anchorOffset),
        focus: caretAt(focusOffset),
        direction: anchorOffset === focusOffset ? 'collapsed' : 'forward',
        collapsed: anchorOffset === focusOffset,
    };
}

/**
 * The stand-in session, trimmed to what a committing composition needs.
 *
 * `canonical` is the canonical document text as the canonical model holds it, deliberately kept apart from the DOM: the
 * recorder reads its length from here, which is the only way a character the IME lost can be told apart from a character
 * the projection failed to render (directive --3).
 */
class Rig implements EditingContext {
    readonly host: EditingHost;
    /** The element the probe reports as the editing host. */
    hostElement: HTMLElement;
    /** Canonical text, held by the rig rather than by the DOM. */
    canonical = '';
    /** Whether the next transaction applies. */
    accept = true;

    snapshotGen = 3;
    projectionGen = 7;
    selection: CanonicalSelection = selectionAt(3, 7, 0, 0);
    held: { id: number; snapshotGeneration: number; projectionGeneration: number; } | null = null;
    readonly requests: TransactionRequest[] = [];
    recoveries = 0;

    constructor(hostElement: HTMLElement) {
        this.hostElement = hostElement;
        // The composition path never consults the engine module - only the caret-navigation paths do, and this file
        // drives none of them - so the stub is empty rather than a copy of the engine surface.
        this.host = new EditingHost({} as unknown as EngineModule, this);
    }

    snapshot(): Snapshot | null {
        return null;
    }

    snapshotGeneration(): number {
        return this.snapshotGen;
    }

    projectionGeneration(): number {
        return this.projectionGen;
    }

    isEditing(): boolean {
        return true;
    }

    nodeOwnership(): 'owned' | 'foreign' {
        return 'owned';
    }

    establishCaret(): CaretOwnership {
        return {
            ok: true,
            selection: this.selection,
            diagnostic: null,
            nativeOwnership: 'owned',
            targetOwnership: 'owned',
            focusOwnership: 'owned',
        };
    }

    currentSelection(): CanonicalSelection | null {
        return this.selection;
    }

    beginComposition(id: number): boolean {
        if (this.held !== null) {
            return false;
        }
        this.held = { id, snapshotGeneration: this.snapshotGen, projectionGeneration: this.projectionGen };
        return true;
    }

    endComposition(): void {
        this.held = null;
    }

    compositionTextUnits(): number {
        return 1024;
    }

    setCompositionContext(): void {
        // The recorder never consults this; the editing host owns the context.
    }

    restoreSelection(): boolean {
        return true;
    }

    transact(request: TransactionRequest): TransactionOutcome {
        this.requests.push(request);
        if (!this.accept) {
            return {
                ok: false,
                status: 'refused',
                canonicalAdvanced: false,
                code: 'transactionRefused',
                engineCode: '',
                detail: 'refused by the rig',
                findings: [],
                commandsApplied: 0,
                mappingSteps: 0,
                snapshotGeneration: this.snapshotGen,
                projectionGeneration: this.projectionGen,
                selectionStatus: 'unchanged',
                projectionFailed: false,
            } as unknown as TransactionOutcome;
        }
        for (const command of request.commands) {
            if ('text' in command) {
                this.canonical += command.text;
            }
        }
        this.snapshotGen += 1;
        this.projectionGen += 1;
        this.selection = selectionAt(this.snapshotGen, this.projectionGen, 0, 0);
        this.held = null;
        return {
            ok: true,
            status: 'applied',
            canonicalAdvanced: true,
            code: null,
            engineCode: '',
            detail: 'dispatched by the rig',
            findings: [],
            commandsApplied: request.commands.length,
            mappingSteps: 0,
            snapshotGeneration: this.snapshotGen,
            projectionGeneration: this.projectionGen,
            selectionStatus: 'restored',
            projectionFailed: false,
        } as unknown as TransactionOutcome;
    }

    recoverProjection(): boolean {
        this.recoveries += 1;
        this.projectionGen += 1;
        this.selection = selectionAt(this.snapshotGen, this.projectionGen, 0, 0);
        if (this.held !== null) {
            this.held = { ...this.held, projectionGeneration: this.projectionGen };
        }
        return true;
    }

    suspendEditing(): void {
        // Not exercised by this file.
    }

    authorNewId(): string | null {
        return null;
    }

    record(): void {
        // Not exercised by this file.
    }
}

/** The probe the recorder is handed: reads only, and never the projection mutation queue. */
class Probe implements ImeProbe {
    constructor(private readonly rig: Rig) {
        this.rig = rig;
    }

    counters() {
        return this.rig.host.countersSummary();
    }

    state() {
        return {
            snapshotGeneration: this.rig.snapshotGen,
            projectionGeneration: this.rig.projectionGen,
            projectedTextUnits: this.rig.canonical.length,
        };
    }

    trace() {
        return this.rig.host.compositionTrace();
    }

    host() {
        return this.rig.hostElement;
    }

    canonicalLength() {
        return this.rig.canonical.length;
    }

    canonicalText() {
        return this.rig.canonical;
    }
}

// ------------------------------------------------------------------ event construction

function compositionStart(): CompositionEvent {
    return new CompositionEvent('compositionstart', { data: '', bubbles: true, cancelable: true });
}

function compositionUpdate(data: string): CompositionEvent {
    return new CompositionEvent('compositionupdate', { data, bubbles: true });
}

function compositionEnd(data: string): CompositionEvent {
    return new CompositionEvent('compositionend', { data, bubbles: true });
}

function composingInput(eventType: 'beforeinput' | 'input', data: string,
    isComposing: boolean, cancelable = true): InputEvent {
    const event = new InputEvent(eventType, {
        inputType: 'insertCompositionText',
        data,
        bubbles: true,
        cancelable,
    });
    Object.defineProperty(event, 'isComposing', { value: isComposing });
    return event;
}

function keyDown(key: string): KeyboardEvent {
    return new KeyboardEvent('keydown', { key, cancelable: true, bubbles: true });
}

let active: Rig | null = null;
let recorder: ImeDiagnostics | null = null;

function rig(options?: { maxRecords?: number; maxEpisodes?: number; maxGaps?: number;
    phraseCapture?: boolean; phraseUnits?: number; } | null, attachRecorder = true): Rig {
    const element = document.createElement('div');
    element.setAttribute('contenteditable', 'true');
    document.body.appendChild(element);
    const created = new Rig(element);
    created.host.attach(document);
    if (attachRecorder) {
        recorder = new ImeDiagnostics(options);
        recorder.attach(document, new Probe(created));
    }
    active = created;
    return created;
}

afterEach(() => {
    if (active !== null) {
        active.host.dispose();
        active = null;
    }
    if (recorder !== null) {
        recorder.detach();
        recorder = null;
    }
    document.body.innerHTML = '';
});

/** One syllable typed the way Chromium delivers it: updates, terminal pair, then compositionend. */
function typeSyllable(data: string): void {
    document.dispatchEvent(compositionStart());
    document.dispatchEvent(compositionUpdate(data));
    document.dispatchEvent(composingInput('beforeinput', data, true));
    document.dispatchEvent(composingInput('input', data, false));
    document.dispatchEvent(compositionEnd(data));
}

// ------------------------------------------------------------------ 1. the observed lifecycle

describe('the recorder observes the native lifecycle', () => {
    test('every event of one syllable is recorded in order', () => {
        rig();
        typeSyllable('\uAC00');

        const report = recorder?.report();
        expect(report).toBeDefined();
        const types = report?.records.map((record) => record.type);
        expect(types).toEqual(['compositionstart', 'compositionupdate', 'beforeinput', 'input',
            'compositionend']);
        // Each event is counted once by the arrival listener and recorded once by the observation listener.
        expect(report?.counters.totalEvents).toBe(5);
        expect(report?.counters.episodes).toBe(1);
    });

    test('the data of each event is measured without being retained', () => {
        rig();
        typeSyllable('\uAC00');

        const report = recorder?.report();
        const end = report?.records.find((record) => record.type === 'compositionend');
        expect(end?.dataUnits).toBe(1);
        expect(end?.dataScript).toBe('Hangul:1');
        expect(end?.phrase).toBeNull();
        expect(report?.counters.phraseCapture).toBe(false);
    });

    test('the editing layer is reported as the thing that cancelled an event', () => {
        const created = rig();
        document.dispatchEvent(compositionStart());
        document.dispatchEvent(compositionUpdate('\uAC00'));
        // The editing layer owns a composition, so it cancels Escape and terminates the composition. The recorder sees
        // the cancellation without having caused it.
        const escape = keyDown('Escape');
        document.dispatchEvent(escape);

        expect(escape.defaultPrevented).toBe(true);
        const report = recorder?.report();
        const last = report?.records[report?.records.length - 1];
        expect(last?.type).toBe('keydown');
        expect(last?.prevented).toBe(true);
        expect(last?.note).toContain('prevented');
        expect(report?.counters.eventsPrevented).toBe(1);
        expect(created.host.countersSummary().compositionCancellations).toBe(1);
        expect(report?.counters.episodes).toBe(1);
    });

    test('the recorder reads the canonical text apart from the DOM', () => {
        const created = rig();
        typeSyllable('\uAC00');

        const report = recorder?.report();
        const end = report?.records.find((record) => record.type === 'compositionend');
        // The rig appends the committed text to its canonical model; the element it stands in for is untouched.
        expect(end?.canonicalLength).toBe(1);
        expect(created.hostElement.textContent).toBe('');
    });
});

// ------------------------------------------------------------------ 2. the first composition against the second

describe('the first composition against the second', () => {
    test('two committed syllables produce two comparable episodes', () => {
        rig();
        typeSyllable('\uAC00');
        typeSyllable('\uAC00');

        const report = recorder?.report();
        expect(report?.episodes.length).toBe(2);
        expect(report?.gaps.map((gap) => gap.boundary)).toEqual(['none', 'none']);
        expect(report?.gaps.map((gap) => gap.deliveredUnits)).toEqual([1, 1]);
        expect(report?.gaps.map((gap) => gap.canonicalDelta)).toEqual([1, 1]);
        expect(report?.gaps.map((gap) => gap.lostUnits)).toEqual([0, 0]);
    });

    test('a second syllable the document never grew by is reported at the commit boundary', () => {
        const created = rig();
        typeSyllable('\uAC00');
        // The IME delivers the second syllable exactly as it delivered the first; the canonical path declines it.
        created.accept = false;
        typeSyllable('\uAC00');

        const report = recorder?.report();
        const second = report?.gaps[1];
        expect(second?.deliveredUnits).toBe(1);
        expect(second?.canonicalDelta).toBe(0);
        expect(second?.lostUnits).toBe(1);
        expect(second?.boundary).toBe('commit');
        expect(report?.episodes[1].endUnits).toBe(1);
        expect(report?.episodes[1].canonicalDelta).toBe(0);
    });

    test('a keystroke the IME never turned into a composition is reported at the keystroke boundary', () => {
        rig();
        typeSyllable('\uAC00');
        // The physical transition between syllables: keys arrive, no composition session opens.
        document.dispatchEvent(keyDown('k'));
        document.dispatchEvent(keyDown('k'));

        const report = recorder?.report();
        expect(report?.counters.compositionStarts).toBe(1);
        expect(report?.counters.keydownsOutsideEpisode).toBe(2);
        expect(report?.episodes.length).toBe(1);
    });

    test('a composition that delivered nothing is reported as empty rather than as a loss', () => {
        rig();
        document.dispatchEvent(compositionStart());
        document.dispatchEvent(compositionEnd(''));

        const report = recorder?.report();
        expect(report?.gaps[0].boundary).toBe('empty');
        expect(report?.gaps[0].compositionObserved).toBe(false);
    });

    test('a host replaced mid-episode is visible inside the episode', () => {
        const created = rig();
        typeSyllable('\uAC00');
        const replacement = document.createElement('div');
        replacement.setAttribute('contenteditable', 'true');
        document.body.appendChild(replacement);
        created.hostElement = replacement;
        typeSyllable('\uAC00');

        const report = recorder?.report();
        expect(report?.counters.hostReplacements).toBe(1);
        expect(report?.episodes[0].hostOrdinals).toBe('0');
        expect(report?.episodes[1].hostOrdinals).toBe('1');
        const replaced = (report?.records ?? []).filter((record) => record.note.includes('host-replaced'));
        expect(replaced.length).toBe(1);
        expect(replaced[0].delta).toContain('host0->1');
    });
});

// ------------------------------------------------------------------ 3. non-interference

describe('the recorder does not change what the editor does', () => {
    test('the same sequence produces the same editing outcome armed and unarmed', () => {
        const armed = rig();
        typeSyllable('\uAC00');
        typeSyllable('\uAC00');
        const armedCounters = { ...armed.host.countersSummary() };
        const armedRequests = armed.requests.length;
        const armedCanonical = armed.canonical;
        const armedTrace = armed.host.compositionTrace();
        armed.host.dispose();

        const unarmed = rig(null, false);
        typeSyllable('\uAC00');
        typeSyllable('\uAC00');

        expect(unarmed.requests.length).toBe(armedRequests);
        expect(unarmed.canonical).toBe(armedCanonical);
        expect({ ...unarmed.host.countersSummary() }).toEqual(armedCounters);
        expect(unarmed.host.compositionTrace()).toEqual(armedTrace);
        expect(armedRequests).toBe(2);
    });

    test('the recorder leaves every event exactly as the editing layer decided', () => {
        const armed = rig();
        const armedKey = keyDown('k');
        document.dispatchEvent(armedKey);
        const armedInput = composingInput('beforeinput', '\uAC00', true);
        document.dispatchEvent(armedInput);
        armed.host.dispose();

        const unarmed = rig(null, false);
        const unarmedKey = keyDown('k');
        document.dispatchEvent(unarmedKey);
        const unarmedInput = composingInput('beforeinput', '\uAC00', true);
        document.dispatchEvent(unarmedInput);

        expect(unarmedKey.defaultPrevented).toBe(armedKey.defaultPrevented);
        expect(unarmedInput.defaultPrevented).toBe(armedInput.defaultPrevented);
    });

    test('the recorder writes nothing into the document', () => {
        const created = rig();
        const mutations: string[] = [];
        const observer = new MutationObserver((records) => {
            records.forEach((record) => {
                mutations.push(`${record.type}:${record.target.nodeName}`);
            });
        });
        observer.observe(document.body, { childList: true, attributes: true, characterData: true, subtree: true });

        document.dispatchEvent(keyDown('k'));
        document.dispatchEvent(compositionStart());
        document.dispatchEvent(compositionUpdate('\uAC00'));
        document.dispatchEvent(compositionEnd('\uAC00'));

        expect(mutations).toEqual([]);
        expect(created.hostElement.getAttribute('contenteditable')).toBe('true');
        observer.disconnect();
    });

    test('detaching removes the observation', () => {
        const created = rig();
        typeSyllable('\uAC00');
        expect(recorder?.detach()).toBe(true);
        const before = recorder?.report().records.length;
        typeSyllable('\uAC00');
        expect(recorder?.report().records.length).toBe(before);
        expect(created.host.countersSummary().compositionStarts).toBe(2);
    });

    test('a second document is refused', () => {
        rig();
        expect(recorder?.attach(document, new Probe(active as Rig))).toBe(false);
    });

    test('a throwing probe is reported rather than allowed to break the page', () => {
        const created = rig(null, false);
        const broken = new ImeDiagnostics();
        const probe: ImeProbe = {
            counters: () => {
                throw new Error('probe failed');
            },
            state: () => {
                throw new Error('probe failed');
            },
            trace: () => {
                throw new Error('probe failed');
            },
            host: () => {
                throw new Error('probe failed');
            },
            canonicalLength: () => {
                throw new Error('probe failed');
            },
            canonicalText: () => null,
        };
        expect(broken.attach(document, probe)).toBe(true);
        document.dispatchEvent(keyDown('k'));
        const report = broken.report();
        expect(report.records.length).toBe(1);
        // counters, state, trace, host and canonicalLength all throw; canonicalText is not consulted while capture is off.
        expect(report.counters.probeErrors).toBe(5);
        expect(report.records[0].hostOrdinal).toBe(-1);
        // The page the recorder was watching keeps working: the composition still reaches the canonical path once.
        typeSyllable('\uAC00');
        expect(created.requests.length).toBe(1);
    });
});

// ------------------------------------------------------------------ 4. bounds

describe('the recorder stays bounded', () => {
    test('the ring reports what it dropped', () => {
        rig({ maxRecords: 4 });
        typeSyllable('\uAC00');
        typeSyllable('\uAC00');

        const report = recorder?.report();
        expect(report?.records.length).toBe(4);
        expect(report?.counters.droppedRecords).toBe(6);
        expect(report?.counters.totalEvents).toBe(10);
    });

    test('a tighter report reports the trim', () => {
        rig();
        typeSyllable('\uAC00');
        typeSyllable('\uAC00');

        const trimmed = recorder?.report(3);
        expect(trimmed?.records.length).toBe(3);
        expect(trimmed?.records[0].type).toBe('beforeinput');
        expect(trimmed?.counters.droppedRecords).toBe(7);
    });

    test('phrase capture is opt-in and capped', () => {
        rig({ phraseCapture: true, phraseUnits: 2 });
        recorder?.setPhraseCapture(true);
        typeSyllable('\uAC00\uAC00\uAC00');

        const report = recorder?.report();
        const end = report?.records.find((record) => record.type === 'compositionend');
        expect(end?.phrase).toBe('\uAC00\uAC00');
        expect(end?.dataUnits).toBe(3);
        expect(report?.counters.phraseTruncations).toBeGreaterThan(0);
        expect(report?.episodes[0].nativeText).toBe('\uAC00\uAC00');
        expect(report?.episodes[0].canonicalText).toBe('\uAC00\uAC00');
    });

    test('the episode and gap rings report their own overflow', () => {
        rig({ maxEpisodes: 2, maxGaps: 1 });
        typeSyllable('\uAC00');
        typeSyllable('\uAC00');
        typeSyllable('\uAC00');

        const report = recorder?.report();
        expect(report?.episodes.length).toBe(2);
        expect(report?.counters.droppedEpisodes).toBe(1);
        expect(report?.counters.episodes).toBe(3);
        expect(report?.gaps.length).toBe(1);
        expect(report?.counters.droppedGaps).toBe(2);
    });
});

// ------------------------------------------------------------------ 5. the surface filter

/**
 * A stage with its own editable host, for the cases where one document carries more than one editing surface.
 *
 * The proof-of-concept page puts three implementations on one document, so a recorder that attributes every event on
 * the page to its own surface would report three identical traces. The filter is what makes the three comparable.
 */
function surface(id: string): { stage: HTMLElement; host: HTMLElement; } {
    const stage = document.createElement('section');
    stage.setAttribute('data-we-poc', id);
    const host = document.createElement('div');
    host.setAttribute('contenteditable', 'true');
    stage.appendChild(host);
    document.body.appendChild(stage);
    return { stage, host };
}

describe('the recorder can attribute events to one editing surface', () => {
    test('a filtered recorder leaves the other surfaces on the page alone', () => {
        const own = rig(null, false);
        const first = surface('poc-a');
        const second = surface('poc-b');
        const filtered = new ImeDiagnostics();
        filtered.attach(document, new Probe(own), first.stage);
        recorder = filtered;

        second.host.dispatchEvent(compositionStart());
        second.host.dispatchEvent(compositionUpdate('\uAC00'));
        second.host.dispatchEvent(compositionEnd('\uAC00'));

        const report = filtered.report();
        expect(report.records.length).toBe(0);
        expect(report.counters.episodes).toBe(0);
        // The events are counted as outside rather than silently dropped, so a reader can tell a filtered recorder
        // apart from an idle one.
        expect(report.counters.eventsOutsideSurface).toBe(3);

        // The same recorder, re-armed with no filter, attributes them. The counters survive a detach, because the
        // retained report is the owner's to read, so the outside count stays where it was.
        filtered.detach();
        filtered.attach(document, new Probe(own));
        second.host.dispatchEvent(compositionStart());
        second.host.dispatchEvent(compositionEnd('\uAC00'));
        expect(filtered.report().counters.episodes).toBe(1);
        expect(filtered.report().counters.eventsOutsideSurface).toBe(3);
    });

    test('the filter is decided where the event arrives, not where it is observed', () => {
        const own = rig(null, false);
        const watched = surface('poc-b');
        const filtered = new ImeDiagnostics();
        filtered.attach(document, new Probe(own), watched.stage);
        recorder = filtered;

        // The stand-in for what the projection replacement does: the element the composition is targeting is taken
        // off the page during that event's own dispatch. Deciding containment in the bubble phase would classify the
        // rest of the composition as outside the surface, which is the phenomenon under study rather than a filter
        // decision, and it is how the lost syllable was hidden from the earlier CDP evidence.
        watched.host.addEventListener('compositionupdate', () => {
            watched.stage.removeChild(watched.host);
        });

        watched.host.dispatchEvent(compositionStart());
        watched.host.dispatchEvent(compositionUpdate('\uAC00'));
        watched.host.dispatchEvent(compositionEnd('\uAC00'));

        const report = filtered.report();
        // Every event that reached the page is attributed to the surface, because containment was decided where the event
        // arrived. Had it been decided again in the bubble phase, the update would have been counted as outside and
        // this recorder would have shown a composition that never started at all - which is how a host replacement
        // underneath a composition hid the lost syllable from the earlier evidence.
        expect(report.counters.eventsOutsideSurface).toBe(0);
        expect(report.counters.totalEvents).toBe(2);
        expect(report.records.map((record) => record.type)).toEqual(['compositionstart', 'compositionupdate']);
        // The asymmetry the recorder exists to make visible: the episode opened and is published, but it never received
        // a terminal buffer, because the node it was typing into had been taken off the page underneath it.
        expect(report.counters.compositionStarts).toBe(1);
        expect(report.episodes[0].updates).toBe(1);
        expect(report.episodes[0].endUnits).toBe(0);
    });

    test('detaching clears the filter with everything else', () => {
        const own = rig(null, false);
        const watched = surface('poc-b');
        const filtered = new ImeDiagnostics();
        filtered.attach(document, new Probe(own), watched.stage);
        filtered.detach();
        filtered.attach(document, new Probe(own));
        recorder = filtered;

        document.dispatchEvent(compositionStart());
        document.dispatchEvent(compositionEnd('\uAC00'));
        const report = filtered.report();
        expect(report.counters.episodes).toBe(1);
        expect(report.counters.eventsOutsideSurface).toBe(0);
    });
});
