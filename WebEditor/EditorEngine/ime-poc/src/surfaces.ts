// WE-M1.4-P.4.2b-R3 (Phase B): the three independent editing implementations.
//
// ////////////////////////////////////////////////////////////////////////////////////////////////////////////
// WHY THESE THREE
//
// R2 concluded that editing-host replacement was not the root cause of the lost initial consonant. That conclusion
// rested on CDP tests that supply a composition buffer and a committed string directly. They never reproduce the
// physical keystroke transition between two syllables, and they never destroy and re-create a focused contenteditable
// element in the middle of one. This page isolates exactly that variable: POC-A is a plain contenteditable the browser
// owns end to end, POC-B is the current WebEditor lifecycle with full projection replacement, and POC-C keeps one
// editable host alive across commits. The same physical keystrokes go into all three, and each one carries its own
// passive recorder so the three traces can be compared line by line.
//
// ////////////////////////////////////////////////////////////////////////////////////////////////////////////
// WHAT THE POC-C EXPERIMENT MEASURED BEFORE IT WAS WRITTEN
//
// A stable editable host is not reachable from the host layer alone, and the reason is in the engine rather than in
// this page:
//
//   - `bridge.ts` refuses every coordinate whose projected root is not attached to the document (`projectionStale`),
//     so the element the session made in the current generation has to be the element on the page;
//   - `renderer.ts` discards the previous projection rather than patching it, by amendment F05, so a rebuild always
//     retires the old nodes and the projection mapping only ever names the new ones.
//
// POC-C therefore keeps the first root the session produced on the page and adopts each later generation's children
// into it. That is the closest a host can get to a stable surface without touching the engine, and the outcome -
// accepted or refused, with the refusal code - is itself the measurement this page exists to produce. It is reported,
// not hidden.
//
// ////////////////////////////////////////////////////////////////////////////////////////////////////////////
// WHAT THIS MODULE NEVER DOES
//
// It adds no listener that could change what the browser does: the only listeners are the passive recorders, which
// cancel nothing and stop nothing, and the page's own buttons. It dispatches no command, no `execCommand`, no synthetic
// event. It keeps no timer, no delay and no language-specific rule. POC-A touches no engine type at all, so the baseline
// really is the browser's own behaviour.
// ////////////////////////////////////////////////////////////////////////////////////////////////////////////

import type { EngineModule, ImeProbe } from '../../browser/src/index';
import { EditorSession, ImeDiagnostics, IME_EMPTY_COUNTERS, IME_ZERO_STATE } from '../../browser/src/index';

/** A caret read: where the page's caret sits inside one surface, and whether it is inside that surface at all. */
export interface PocCaret {
    offset: number;
    inSurface: boolean;
}

/** One editing implementation, with its own stage, its own recorder and its own honest text read. */
export interface PocSurface {
    readonly id: string;
    readonly label: string;
    readonly mechanism: string;
    readonly stage: HTMLElement;
    readonly recorder: ImeDiagnostics;
    /** The element currently carrying `contenteditable="true"` for this surface, or null when it has none. */
    editableHost(): HTMLElement | null;
    /** What the surface currently holds, read from that surface alone. */
    text(): string;
    /** Where the page's caret sits relative to this surface. */
    caret(): PocCaret | null;
    /** This surface's own count of times its editable host element was replaced. */
    hostReplacements(): number;
    /** What the canonical transaction engine says about this surface's compositions, or null with no engine. */
    compositionOutcome(): { commits: number; refusals: number; } | null;
    /**
     * How this surface was asked to paint. `null` counts the occasions the session handed over no root at all, which is
     * a different event from a replacement and the only one that can leave a stage empty; `detached` counts the occasions
     * the engine had already taken this surface's own root off the page before the painter was called.
     */
    paintCalls(): { null: number; root: number; adopted: number; detached: number; } | null;
    dispose(): void;
}

/** A plain, engine-free caret read. It writes nothing and dispatches nothing. */
function caretIn(surface: HTMLElement): PocCaret | null {
    const doc = surface.ownerDocument;
    if (doc === null) {
        return null;
    }
    const selection = doc.getSelection();
    if (selection === null || selection.rangeCount === 0) {
        return null;
    }
    const range = selection.getRangeAt(0);
    if (!surface.contains(range.startContainer)) {
        return { offset: 0, inSurface: false };
    }
    const probe = doc.createRange();
    probe.selectNodeContents(surface);
    probe.setEnd(range.startContainer, range.startOffset);
    return { offset: probe.toString().length, inSurface: true };
}

/** The element inside a stage that currently carries the editing attribute. */
function editableHostWithin(stage: HTMLElement): HTMLElement | null {
    const found = stage.querySelector('[contenteditable="true"]');
    return found === null ? null : found as HTMLElement;
}

//////////////////////////////////////////////////////////////////////////////////////////////////////////////
// POC-A: the browser-native baseline
//////////////////////////////////////////////////////////////////////////////////////////////////////////////

export class NativeSurface implements PocSurface {
    readonly id = 'poc-a';
    readonly label = 'POC-A browser-native baseline';
    readonly mechanism = 'contenteditable element, no canonical transaction, no projection replacement, no composition cancellation';
    readonly stage: HTMLElement;
    readonly recorder = new ImeDiagnostics();

    private host: HTMLElement;
    private replacements = 0;

    constructor(document: Document) {
        const stage = document.createElement('section');
        stage.setAttribute('data-we-poc', this.id);
        stage.setAttribute('aria-label', this.label);
        const host = document.createElement('div');
        host.setAttribute('data-we-poc', this.id);
        host.setAttribute('contenteditable', 'true');
        host.setAttribute('spellcheck', 'false');
        // The same paragraph shape the projection uses, so the baseline differs from POC-B in the engine rather than in
        // the DOM shape it happens to have.
        const paragraph = document.createElement('p');
        paragraph.appendChild(document.createElement('br'));
        host.appendChild(paragraph);
        stage.appendChild(host);
        this.stage = stage;
        this.host = host;
    }

    attach(document: Document): void {
        // No session and no canonical document, so the probe reports the exported zero readings rather than inventing
        // values: the baseline's committed text is the DOM text, and the recorder reads it from the episode's own
        // `input` events. The counters are copied because `report()` annotates the object it is handed.
        const probe: ImeProbe = {
            counters: () => ({ ...IME_EMPTY_COUNTERS }),
            state: () => IME_ZERO_STATE,
            trace: () => [],
            host: () => this.host,
            canonicalLength: () => 0,
            canonicalText: () => null,
        };
        this.recorder.attach(document, probe, this.stage);
    }

    compositionOutcome(): { commits: number; refusals: number; } | null {
        return null;
    }

    paintCalls(): { null: number; root: number; adopted: number; detached: number; } | null {
        return null;
    }

    editableHost(): HTMLElement | null {
        return this.host;
    }

    text(): string {
        return this.host.textContent ?? '';
    }

    caret(): PocCaret | null {
        return caretIn(this.stage);
    }

    hostReplacements(): number {
        return this.replacements;
    }

    dispose(): void {
        this.recorder.detach();
    }
}

//////////////////////////////////////////////////////////////////////////////////////////////////////////////
// POC-B: the current WebEditor behaviour
//////////////////////////////////////////////////////////////////////////////////////////////////////////////

class SessionSurface implements PocSurface {
    readonly id: string;
    readonly label: string;
    readonly mechanism: string;
    readonly stage: HTMLElement;
    readonly recorder = new ImeDiagnostics();

    private session: EditorSession;
    private current: HTMLElement | null = null;
    private replacements = 0;
    private paintedNull = 0;
    private paintedRoot = 0;
    private adoptedRoot = 0;
    private detachedRepairs = 0;
    /** How this surface places a root the session produced: replace, or adopt into the host it keeps. */
    private place: (root: HTMLElement | null) => void;

    constructor(engine: EngineModule, document: Document, id: string, label: string, mechanism: string,
        persistent: boolean) {
        this.id = id;
        this.label = label;
        this.mechanism = mechanism;

        const stage = document.createElement('section');
        stage.setAttribute('data-we-poc', id);
        stage.setAttribute('aria-label', label);
        this.stage = stage;

        const session = new EditorSession(engine);
        this.session = session;
        // The painter is the whole of the difference between POC-B and POC-C. The session calls it for every accepted
        // transaction and for every controlled recovery; it does not call it for the first projection, which the owner
        // of the container places from the open outcome, exactly as the Playground host does.
        this.place = persistent ? (root) => this.adopt(root) : (root) => this.replace(root);
        session.setProjectionPainter((root) => this.place(root));
        session.initialize();
        session.attachSelection(document);
        session.attachEditing(document);
        session.setEditing(true);
        // A valid empty document, created through the same canonical boundary every other document comes through. The
        // person types into it from nothing, which is the state the product owner's failing case starts from.
        const opened = session.newEmpty();
        this.place(opened.render === null || opened.render === undefined ? null : opened.render.root);
    }

    /** The full projection replacement the Playground performs: the stage is cleared and the new root is appended. */
    private replace(root: HTMLElement | null): void {
        while (this.stage.firstChild !== null) {
            this.stage.removeChild(this.stage.firstChild);
        }
        if (root === null) {
            this.paintedNull += 1;
            return;
        }
        this.paintedRoot += 1;
        if (this.current !== null) {
            this.replacements += 1;
        }
        this.current = root;
        this.stage.appendChild(root);
    }

    /**
     * POC-C's reconciliation: the first root stays, and every later generation's children move into it.
     *
     * The element the session made in the later generation is deliberately left off-page, because the point of the
     * experiment is that the element the person is typing into never changes. Whether the session still accepts the
     * next commit is the measurement; the answer is read back through `session.editingCounters()`.
     *
     * The renderer takes the previous root off the page itself (`releasePreviousRoot`, renderer.ts:699), so by the time
     * this painter runs the kept host may already be detached. Re-attaching it is the targeted reconciliation this
     * proof of concept evaluates, and `detached` counts how often the engine forced it.
     */
    private adopt(root: HTMLElement | null): void {
        if (root === null) {
            this.paintedNull += 1;
            while (this.stage.firstChild !== null) {
                this.stage.removeChild(this.stage.firstChild);
            }
            this.current = null;
            return;
        }
        this.adoptedRoot += 1;
        if (this.current === null) {
            this.current = root;
            this.stage.appendChild(root);
            return;
        }
        if (this.current === root) {
            return;
        }
        const host = this.current;
        if (host.parentNode === null) {
            this.detachedRepairs += 1;
            this.stage.appendChild(host);
        }
        while (host.firstChild !== null) {
            host.removeChild(host.firstChild);
        }
        while (root.firstChild !== null) {
            host.appendChild(root.firstChild);
        }
    }

    attach(document: Document): void {
        const session = this.session;
        const probe: ImeProbe = {
            counters: () => session.editingCounters(),
            state: () => {
                const summary = session.summary();
                return {
                    snapshotGeneration: summary.snapshotGeneration,
                    projectionGeneration: summary.projectionGeneration,
                    projectedTextUnits: summary.projectedTextUnits ?? 0,
                };
            },
            trace: () => session.compositionTrace(),
            host: () => session.projectedRoot(),
            // `exportCanonical` is the only route to canonical text, and it is read here only because this is a
            // diagnostic surface; the recorder calls it once per observed event and never drains anything.
            canonicalLength: () => session.exportCanonical().text.length,
            canonicalText: () => session.exportCanonical().text,
        };
        this.recorder.attach(document, probe, this.stage);
    }

    editableHost(): HTMLElement | null {
        return editableHostWithin(this.stage);
    }

    text(): string {
        return this.session.exportCanonical().text;
    }

    caret(): PocCaret | null {
        return caretIn(this.stage);
    }

    hostReplacements(): number {
        return this.replacements;
    }

    paintCalls(): { null: number; root: number; adopted: number; detached: number; } {
        return { null: this.paintedNull, root: this.paintedRoot, adopted: this.adoptedRoot, detached: this.detachedRepairs };
    }

    /** What the session itself says about the compositions this surface attempted. */
    compositionOutcome(): { commits: number; refusals: number; } {
        const counters = this.session.editingCounters();
        return { commits: counters.compositionCommits, refusals: counters.compositionRefusals };
    }

    dispose(): void {
        this.recorder.detach();
        this.session.dispose();
    }
}

export class CurrentBehaviourSurface extends SessionSurface {
    constructor(engine: EngineModule, document: Document) {
        super(engine, document, 'poc-b', 'POC-B current WebEditor behaviour',
            'EditorSession with the full projection replacement the Playground performs', false);
    }
}

export class PersistentHostSurface extends SessionSurface {
    constructor(engine: EngineModule, document: Document) {
        super(engine, document, 'poc-c', 'POC-C persistent native input surface',
            'EditorSession whose editable host is kept and whose later generations are reconciled into it', true);
    }
}
