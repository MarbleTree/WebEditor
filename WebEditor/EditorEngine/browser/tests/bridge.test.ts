// @vitest-environment jsdom
// WE-M1.4-P.2b (WP6): the bidirectional DOM position bridge.
//
// Every expected value below is authored independently of the implementation: the DOM paths are written from the
// projection's published node shapes, the UTF-16 offsets are counted by hand, and the canonical logical coordinates
// are the code-point offsets the accepted engine publishes for the same fixture. There is no mirrored conversion
// anywhere in this file, which is what makes a round trip evidence rather than a tautology (directive section 10).
//
// The engine is the real published one, so caret legality is the engine's answer and not this module's guess.

import { describe, test, expect, afterEach } from 'vitest';
import { loadDocument, createSnapshot, resolvePosition, createPosition, normalizePosition, moveCursor,
    createSelection, getSelectionRange, collapseSelection, applyTransaction, mapPosition, mapSelection,
    selectRange, findById, getSiblingAddresses, createHistory } from '../../src/index';
import { FlowRenderer, RenderOutcome } from '../src/renderer';
import { EditorSession } from '../src/session';
import { CoordinateBridge, BRIDGE_AFFINITY, BridgeConversion } from '../src/bridge';
import { allowancesOf, PRESENTATION_ALLOWANCE_KEYS, PresentationAllowances } from '../src/limits';
import { buildOffsetMap } from '../src/offsetMap';
import { SnapshotAddress } from '../../src/traversal/types';
import { Snapshot } from '../../src/snapshot/snapshot';

// The engine module the bridge is injected with. `resolvePosition` is the published caret authority; the six
// navigation and selection entry points are the P.2c surface the capability proof now requires (plan §11 PR-01), and
// they are the real published functions rather than stubs so a test can tell a refusal from a fault. P.3 adds the
// transaction, mapping, selection-content and identity entry points the editing layer declares, so the injected module
// still satisfies the widened proof.
const ENGINE = {
    loadDocument: loadDocument,
    createSnapshot: createSnapshot,
    registerRoot: () => true,
    disposeRoot: () => true,
    resolvePosition: resolvePosition,
    createPosition: createPosition,
    normalizePosition: normalizePosition,
    moveCursor: moveCursor,
    createSelection: createSelection,
    getSelectionRange: getSelectionRange,
    collapseSelection: collapseSelection,
    applyTransaction: applyTransaction,
    mapPosition: mapPosition,
    mapSelection: mapSelection,
    selectRange: selectRange,
    findById: findById,
    getSiblingAddresses: getSiblingAddresses,
    createHistory: createHistory,
};

function snapshotOf(documentText: object) {
    const loaded = loadDocument(JSON.stringify(documentText), null);
    if (!loaded.accepted) {
        throw new Error('fixture must be accepted: '
            + loaded.diagnostics.map((d) => d.code + ' ' + d.message).join('; '));
    }
    const made = createSnapshot(loaded.document!, null);
    if (!made.ok) {
        throw new Error('fixture must publish: '
            + made.diagnostics.map((d) => d.code + ' ' + d.message).join('; '));
    }
    return { snapshot: made.snapshot!, identity: made.snapshot!.identity };
}

const SECTION0 = [{ container: 'sections', index: 0 }];
function address(identity: string, path: object[]): SnapshotAddress {
    return { snapshotId: identity, path: path as SnapshotAddress['path'] };
}
function blockAddress(identity: string, index: number): SnapshotAddress {
    return address(identity, [...SECTION0, { container: 'blocks', index }]);
}

function flowDocument(blocks: object[]): object {
    return {
        schema: 'djson',
        version: 2,
        minor: 0,
        layoutMode: 'flow',
        features: ['styles', 'sections'],
        sections: [{ id: 's1', blocks }],
    };
}

function paragraph(id: string, content: object[]): object {
    return { id: id, type: 'paragraph', content };
}

interface Fixture {
    snapshot: Snapshot;
    identity: string;
    renderer: FlowRenderer;
    bridge: CoordinateBridge;
    root: HTMLElement;
    allowances: PresentationAllowances;
}

/**
 * Project one document through the real renderer and attach the coordinate index, as the session does on commit. The
 * root is put on the page first: `elementOf` refuses a node that is no longer connected, so a projection that was never
 * attached is not the projection in force (the same rule the session and renderer tests observe). The host defaults to
 * the document body; a test that wants to move the root between hosts passes one explicitly.
 */
const attached: HTMLElement[] = [];

function project(documentText: object, overrides?: Partial<PresentationAllowances>,
    host?: HTMLElement): Fixture {
    const made = snapshotOf(documentText);
    const allowances = allowancesOf(overrides ?? null).allowances;
    const renderer = new FlowRenderer(allowances);
    const bridge = new CoordinateBridge(ENGINE, renderer, allowances);
    const outcome = renderer.render(made.snapshot);
    if (!outcome.ok) {
        throw new Error('fixture must project: '
            + outcome.faults.map((f) => f.code + ' ' + f.detail).join('; '));
    }
    const root = outcome.root as HTMLElement;
    (host ?? document.body).appendChild(root);
    attached.push(root);
    bridge.attach(made.snapshot, outcome);
    return {
        snapshot: made.snapshot,
        identity: made.identity,
        renderer,
        bridge,
        root,
        allowances,
    };
}

afterEach(() => {
    for (const root of attached.splice(0)) {
        if (root.isConnected) {
            root.remove();
        }
    }
});

/**
 * Re-project into an existing fixture. The new root is put on the page first, exactly as the session's host does: a
 * projection that was never attached is not the projection in force, and `elementOf` refuses its own nodes for it.
 */
function reproject(f: Fixture, snapshot: Snapshot): RenderOutcome {
    const outcome = f.renderer.render(snapshot);
    if (!outcome.ok) {
        throw new Error('the projection must succeed: '
            + outcome.faults.map((x) => x.code + ' ' + x.detail).join('; '));
    }
    const root = outcome.root as HTMLElement;
    document.body.appendChild(root);
    attached.push(root);
    return outcome;
}

/** A DOM path written by hand: child indices down from the projected root. */
function at(root: Node, path: number[]): Node {
    let current: Node = root;
    for (const index of path) {
        const next: Node | undefined = current.childNodes[index];
        if (next === undefined) {
            throw new Error('the projection has no child at path index ' + index);
        }
        current = next;
    }
    return current;
}

function coordinate(result: ReturnType<CoordinateBridge['mapDomPosition']>, node: Node, domOffset: number,
    container: SnapshotAddress, logicalOffset: number): void {
    if (!result.ok) {
        throw new Error('expected a coordinate, got ' + result.code + ' ' + result.reason);
    }
    expect(result.node).toBe(node);
    expect(result.domOffset).toBe(domOffset);
    expect(result.container).toEqual(container);
    expect(result.logicalOffset).toBe(logicalOffset);
    expect(result.caret).toBe(true);
}

function refused(result: ReturnType<CoordinateBridge['mapDomPosition']>, code: string): void {
    if (result.ok) {
        throw new Error('expected a refusal of ' + code + ', got logical offset ' + result.logicalOffset);
    }
    if (result.code !== code) {
        throw new Error('expected a refusal of ' + code + ', got ' + result.code + ' ' + result.reason);
    }
}

/** The refusal code, read without narrowing the caller's result. 'ok' when a coordinate came back. */
function codeOf(result: BridgeConversion): string {
    return result.ok ? 'ok' : result.code;
}

/** The refusal reason, read without narrowing the caller's result. */
function reasonOf(result: BridgeConversion): string {
    return result.ok ? '' : result.reason;
}

/** The canonical text a fixture publishes, read before a DOM tampering so a refusal can be proved not to have imported it. */
function beforeCanonical(f: Fixture): string {
    return f.snapshot.canonicalText().text;
}

// ---------------------------------------------------------------- fixtures

// One plain run. DOM: root > div > span > "Hello".
const HELLO = flowDocument([paragraph('p1', [{ text: 'Hello' }])]);

// Two runs, differently formatted. DOM: root > div > [span > "ab", span > "cd"].
const ADJACENT = flowDocument([paragraph('p1', [
    { text: 'ab', marks: ['bold'] },
    { text: 'cd' },
])]);

// "A" + U+1F60D + "B": four UTF-16 units, three code points.
const SURROGATE = flowDocument([paragraph('p1', [{ text: 'A\ud83d\ude0dB' }])]);

// "e" + U+0300 + "x": three units, three code points, two grapheme clusters.
const COMBINING = flowDocument([paragraph('p1', [{ text: 'e\u0300x' }])]);

// A family emoji spelled with ZWJS: five units, three code points, one grapheme cluster.
const ZWJ = flowDocument([paragraph('p1', [{ text: '\ud83d\udc6d\u200d\ud83d\udc6d' }])]);

// "a" + line break + tab + "b": four logical units, only two of them text.
const STRUCTURAL_INLINE = flowDocument([paragraph('p1', [
    { text: 'a' },
    { type: 'lineBreak' },
    { type: 'tab' },
    { text: 'b' },
])]);

// "a" + an extension inline + "b": the extension projects as a placeholder.
const PLACEHOLDER = flowDocument([paragraph('p1', [
    { text: 'a' },
    { type: 'ext:acme.widget' },
    { text: 'b' },
])]);

// "ab" + an empty text occurrence + "cd". The canonical layer normalises the empty occurrence to an inline with no
// type, which carries one logical unit and projects as a placeholder; the bridge's derived prefix is proved against
// the engine's own container length, so the shift is the engine's, not this module's invention.
const ZERO_LENGTH = flowDocument([paragraph('p1', [
    { text: 'ab' },
    { text: '' },
    { text: 'cd' },
])]);

// An empty flow block: DOM root > div > span(affordance), with no text content anywhere.
const EMPTY = flowDocument([paragraph('p1', [])]);

// A note reference between two runs: an atomic inline item, one logical unit, no addressable interior.
const ATOMIC = flowDocument([paragraph('p1', [
    { text: 'a' },
    { type: 'noteRef' },
    { text: 'b' },
])]);

// A table whose cell paragraph is a nested supported text container.
const TABLE = flowDocument([
    {
        id: 't1',
        type: 'table',
        columns: [{ width: 165 }],
        rows: [{
            id: 'r1',
            cells: [{
                id: 'c1',
                blocks: [{ id: 'c1p', type: 'paragraph', content: [{ text: 'Cell' }] }],
            }],
        }],
    },
]);

// A blockquote whose paragraph is a nested supported text container.
const QUOTE = flowDocument([
    {
        id: 'q1',
        type: 'blockquote',
        blocks: [{ id: 'q1p', type: 'paragraph', content: [{ text: 'Quoted' }] }],
    },
]);

// Three runs each carrying one surrogate pair: the aggregate, not any single run, is what the entry allowance must
// cover. R1 F02 inventory: 7 addressable nodes + 1 container record + 3 run records + 3 pair entries + 3 child-slot
// entries + 4 cumulative-prefix entries = 21.
const THREE_PAIRS = flowDocument([paragraph('p1', [
    { text: 'A\ud83d\ude0dB' },
    { text: 'C\ud83d\ude0dD' },
    { text: 'E\ud83d\ude0dF' },
])]);

describe('DOM to logical conversion', () => {
    test('a text-node offset becomes the engine\'s code-point offset', () => {
        const f = project(HELLO);
        const text = at(f.root, [0, 0, 0, 0]);
        const container = blockAddress(f.identity, 0);

        coordinate(f.bridge.mapDomPosition(text, 0, BRIDGE_AFFINITY.downstream), text, 0, container, 0);
        coordinate(f.bridge.mapDomPosition(text, 2, BRIDGE_AFFINITY.downstream), text, 2, container, 2);
        coordinate(f.bridge.mapDomPosition(text, 5, BRIDGE_AFFINITY.upstream), text, 5, container, 5);
    });

    test('an element child boundary is accepted where it resolves to one coordinate', () => {
        const f = project(HELLO);
        const paragraphElement = at(f.root, [0, 0]);
        const container = blockAddress(f.identity, 0);

        // Before child 0 is logical 0; after the only child is the container's own length.
        coordinate(f.bridge.mapDomPosition(paragraphElement, 0, BRIDGE_AFFINITY.downstream),
            paragraphElement, 0, container, 0);
        coordinate(f.bridge.mapDomPosition(paragraphElement, 1, BRIDGE_AFFINITY.upstream),
            paragraphElement, 1, container, 5);
    });

    test('a run wrapper\'s two child boundaries are the run\'s own ends', () => {
        const f = project(HELLO);
        const wrapper = at(f.root, [0, 0, 0]);
        const container = blockAddress(f.identity, 0);

        coordinate(f.bridge.mapDomPosition(wrapper, 0, BRIDGE_AFFINITY.downstream), wrapper, 0, container, 0);
        coordinate(f.bridge.mapDomPosition(wrapper, 1, BRIDGE_AFFINITY.upstream), wrapper, 1, container, 5);

        // An offset that is not a boundary of a one-child wrapper is not a coordinate at all.
        refused(f.bridge.mapDomPosition(wrapper, 5, BRIDGE_AFFINITY.downstream), 'invalidPosition');
    });

    test('a supplementary character is one logical unit across two UTF-16 units', () => {
        const f = project(SURROGATE);
        const text = at(f.root, [0, 0, 0, 0]);
        const container = blockAddress(f.identity, 0);

        coordinate(f.bridge.mapDomPosition(text, 0, BRIDGE_AFFINITY.downstream), text, 0, container, 0);
        coordinate(f.bridge.mapDomPosition(text, 1, BRIDGE_AFFINITY.downstream), text, 1, container, 1);
        coordinate(f.bridge.mapDomPosition(text, 3, BRIDGE_AFFINITY.downstream), text, 3, container, 2);
        coordinate(f.bridge.mapDomPosition(text, 4, BRIDGE_AFFINITY.downstream), text, 4, container, 3);
    });

    test('an offset between the two units of a surrogate pair is refused, and the two boundaries are reported', () => {
        const f = project(SURROGATE);
        const text = at(f.root, [0, 0, 0, 0]);
        const result = f.bridge.mapDomPosition(text, 2, BRIDGE_AFFINITY.downstream);
        if (result.ok) {
            throw new Error('a surrogate interior must never be adopted as a coordinate');
        }
        expect(result.code).toBe('invalidPosition');
        // R1 F04: 'A' + U+1F60D + 'B' puts the pair's high surrogate at run-relative UTF-16 offset 1. The addressable
        // boundaries are 1 and 3; 2 is the interior itself. P.2b reported 2 as the upper boundary, which named the
        // interior as if it were a usable position, so this expected value changes by R1's correction.
        expect(result.lowerBound).toBe(1);
        expect(result.upperBound).toBe(3);
        expect(result.boundScale).toBe('utf16-run-relative');
    });

    test('an offset inside a combining sequence is a valid coordinate and not a caret', () => {
        const f = project(COMBINING);
        const text = at(f.root, [0, 0, 0, 0]);
        const container = blockAddress(f.identity, 0);

        coordinate(f.bridge.mapDomPosition(text, 0, BRIDGE_AFFINITY.downstream), text, 0, container, 0);
        coordinate(f.bridge.mapDomPosition(text, 2, BRIDGE_AFFINITY.downstream), text, 2, container, 2);
        coordinate(f.bridge.mapDomPosition(text, 3, BRIDGE_AFFINITY.downstream), text, 3, container, 3);

        const inside = f.bridge.mapDomPosition(text, 1, BRIDGE_AFFINITY.downstream);
        if (inside.ok) {
            throw new Error('a grapheme-interior caret must be refused, not snapped');
        }
        expect(inside.code).toBe('positionUnmappable');
        expect(inside.lowerBound).toBe(0);
        expect(inside.upperBound).toBe(2);
    });

    test('a ZWJ sequence is one cluster: its interior code points are refused in both scales', () => {
        const f = project(ZWJ);
        const text = at(f.root, [0, 0, 0, 0]);
        const container = blockAddress(f.identity, 0);

        coordinate(f.bridge.mapDomPosition(text, 0, BRIDGE_AFFINITY.downstream), text, 0, container, 0);
        coordinate(f.bridge.mapDomPosition(text, 5, BRIDGE_AFFINITY.downstream), text, 5, container, 3);

        // Code points 1 and 2 are inside the cluster. They are reached at UTF-16 offsets 2 and 3, which are legal
        // UTF-16 boundaries; the engine says the code points they convert to are not carets. Nothing here relocates them.
        for (const utf16Offset of [2, 3]) {
            const inside = f.bridge.mapDomPosition(text, utf16Offset, BRIDGE_AFFINITY.downstream);
            if (inside.ok) {
                throw new Error('offset ' + utf16Offset + ' became a caret inside a grapheme cluster');
            }
            expect(inside.code).toBe('positionUnmappable');
            expect(inside.lowerBound).toBe(0);
            expect(inside.upperBound).toBe(3);
        }

        // Offsets 1 and 4 are a different fault: each is inside a surrogate pair, in the DOM's own scale, so the pair
        // boundary is what is reported. R1 F04: the upper boundary is the offset *after* the pair (pairStart + 2), not
        // pairStart + 1, which is the interior. The scale names the space these bounds live in.
        for (const [utf16Offset, pairStart] of [[1, 0], [4, 3]] as const) {
            const pair = f.bridge.mapDomPosition(text, utf16Offset, BRIDGE_AFFINITY.downstream);
            if (pair.ok) {
                throw new Error('a surrogate interior must never be adopted as a coordinate');
            }
            expect(pair.code).toBe('invalidPosition');
            expect(pair.lowerBound).toBe(pairStart);
            expect(pair.upperBound).toBe(pairStart + 2);
            expect(pair.boundScale).toBe('utf16-run-relative');
        }
    });

    test('line breaks and tabs contribute logical units without offering an addressable interior', () => {
        const f = project(STRUCTURAL_INLINE);
        const container = blockAddress(f.identity, 0);

        // root > div > [span > "a", br, span > glyph, span > "b"]
        const runText = at(f.root, [0, 0, 0, 0]);
        const lineBreak = at(f.root, [0, 0, 1]);
        const tab = at(f.root, [0, 0, 2]);
        const tabGlyph = at(f.root, [0, 0, 2, 0]);
        const secondText = at(f.root, [0, 0, 3, 0]);

        coordinate(f.bridge.mapDomPosition(runText, 1, BRIDGE_AFFINITY.downstream), runText, 1, container, 1);
        coordinate(f.bridge.mapDomPosition(secondText, 0, BRIDGE_AFFINITY.downstream), secondText, 0, container, 3);
        coordinate(f.bridge.mapDomPosition(secondText, 1, BRIDGE_AFFINITY.downstream), secondText, 1, container, 4);

        // The container\'s child boundaries are the only coordinates around a non-text inline.
        for (const [childIndex, logical] of [[1, 1], [2, 2], [3, 3], [4, 4]] as const) {
            coordinate(f.bridge.mapDomPosition(at(f.root, [0, 0]), childIndex, BRIDGE_AFFINITY.downstream),
                at(f.root, [0, 0]), childIndex, container, logical);
        }

        refused(f.bridge.mapDomPosition(lineBreak, 0, BRIDGE_AFFINITY.downstream), 'positionUnmappable');
        refused(f.bridge.mapDomPosition(tab, 0, BRIDGE_AFFINITY.downstream), 'positionUnmappable');
        refused(f.bridge.mapDomPosition(tabGlyph, 0, BRIDGE_AFFINITY.downstream), 'positionUnmappable');
    });

    test('placeholders, atomic items and unsupported inline content carry no coordinate', () => {
        for (const document of [PLACEHOLDER, ATOMIC]) {
            const f = project(document);
            const placeholder = at(f.root, [0, 0, 1]);
            const label = at(f.root, [0, 0, 1, 0]);

            refused(f.bridge.mapDomPosition(placeholder, 0, BRIDGE_AFFINITY.downstream), 'positionUnmappable');
            refused(f.bridge.mapDomPosition(label, 0, BRIDGE_AFFINITY.downstream), 'positionUnmappable');

            // The container boundaries on either side of them are coordinates.
            coordinate(f.bridge.mapDomPosition(at(f.root, [0, 0]), 1, BRIDGE_AFFINITY.downstream),
                at(f.root, [0, 0]), 1, blockAddress(f.identity, 0), 1);
            coordinate(f.bridge.mapDomPosition(at(f.root, [0, 0]), 2, BRIDGE_AFFINITY.downstream),
                at(f.root, [0, 0]), 2, blockAddress(f.identity, 0), 2);
        }
    });

    test('a zero-length authored run is never a coordinate target', () => {
        const f = project(ZERO_LENGTH);
        const container = blockAddress(f.identity, 0);
        const firstText = at(f.root, [0, 0, 0, 0]);
        const thirdText = at(f.root, [0, 0, 2, 0]);

        coordinate(f.bridge.mapDomPosition(firstText, 2, BRIDGE_AFFINITY.downstream), firstText, 2, container, 2);
        coordinate(f.bridge.mapDomPosition(thirdText, 0, BRIDGE_AFFINITY.downstream), thirdText, 0, container, 3);
        coordinate(f.bridge.mapDomPosition(thirdText, 2, BRIDGE_AFFINITY.downstream), thirdText, 2, container, 5);

        // The normalised empty occurrence projects as a placeholder, so it has no addressable interior.
        refused(f.bridge.mapDomPosition(at(f.root, [0, 0, 1]), 0, BRIDGE_AFFINITY.downstream), 'positionUnmappable');
    });

    test('a nested supported text container keeps its own address', () => {
        const f = project(TABLE);
        // root > section > table > tbody > tr > td > p > span > text. The colgroup is child 0 of the table, so the
        // row group is child 1.
        const cellText = at(f.root, [0, 0, 1, 0, 0, 0, 0, 0]);
        const cell = address(f.identity, [
            ...SECTION0,
            { container: 'blocks', index: 0 },
            { container: 'rows', index: 0 },
            { container: 'cells', index: 0 },
            { container: 'blocks', index: 0 },
        ]);

        coordinate(f.bridge.mapDomPosition(cellText, 0, BRIDGE_AFFINITY.downstream), cellText, 0, cell, 0);
        coordinate(f.bridge.mapDomPosition(cellText, 4, BRIDGE_AFFINITY.upstream), cellText, 4, cell, 4);

        // The read-only containers themselves are outside the addressable projection (CC-11).
        refused(f.bridge.mapDomPosition(at(f.root, [0, 0]), 0, BRIDGE_AFFINITY.downstream),
            'outsideProjection');
    });

    test('a blockquote is read-only but its paragraph is addressable', () => {
        const f = project(QUOTE);
        const nested = address(f.identity, [...SECTION0, { container: 'blocks', index: 0 },
            { container: 'blocks', index: 0 }]);
        // root > section > blockquote > p > span > text.
        const text = at(f.root, [0, 0, 0, 0, 0]);

        coordinate(f.bridge.mapDomPosition(text, 3, BRIDGE_AFFINITY.downstream), text, 3, nested, 3);
        refused(f.bridge.mapDomPosition(at(f.root, [0, 0]), 0, BRIDGE_AFFINITY.downstream),
            'outsideProjection');
    });

    test('affinity is required at the boundary and is never inferred', () => {
        const f = project(HELLO);
        const text = at(f.root, [0, 0, 0, 0]);
        refused(f.bridge.mapDomPosition(text, 2, ''), 'invalidPosition');
        refused(f.bridge.mapDomPosition(text, 2, 'sideways'), 'invalidPosition');
    });

    test('an offset outside the node\'s own range is refused rather than clamped', () => {
        const f = project(HELLO);
        const text = at(f.root, [0, 0, 0, 0]);
        const out = f.bridge.mapDomPosition(text, 9, BRIDGE_AFFINITY.downstream);
        if (out.ok) {
            throw new Error('an out-of-range offset was adopted');
        }
        expect(out.code).toBe('invalidPosition');
        expect(out.lowerBound).toBe(0);
        expect(out.upperBound).toBe(5);

        for (const bad of [-1, 1.5, Number.NaN]) {
            refused(f.bridge.mapDomPosition(text, bad, BRIDGE_AFFINITY.downstream), 'invalidPosition');
        }
    });
});

describe('logical to DOM conversion', () => {
    test('a logical offset resolves to the run\'s text node at a UTF-16 offset', () => {
        const f = project(HELLO);
        const text = at(f.root, [0, 0, 0, 0]);
        const container = blockAddress(f.identity, 0);

        coordinate(f.bridge.mapLogicalPosition(f.snapshot, container, 0, BRIDGE_AFFINITY.downstream),
            text, 0, container, 0);
        coordinate(f.bridge.mapLogicalPosition(f.snapshot, container, 2, BRIDGE_AFFINITY.downstream),
            text, 2, container, 2);
        coordinate(f.bridge.mapLogicalPosition(f.snapshot, container, 5, BRIDGE_AFFINITY.upstream),
            text, 5, container, 5);
    });

    test('equivalent adjacent-run boundaries resolve deterministically by affinity', () => {
        const f = project(ADJACENT);
        const firstText = at(f.root, [0, 0, 0, 0]);
        const secondText = at(f.root, [0, 0, 1, 0]);
        const container = blockAddress(f.identity, 0);

        // Both DOM positions mean logical offset 2. The affinity decides which one the caret belongs to.
        coordinate(f.bridge.mapLogicalPosition(f.snapshot, container, 2, BRIDGE_AFFINITY.upstream),
            firstText, 2, container, 2);
        coordinate(f.bridge.mapLogicalPosition(f.snapshot, container, 2, BRIDGE_AFFINITY.downstream),
            secondText, 0, container, 2);

        // The same call twice gives the same node, so the tie-break is not a DOM accident.
        const first = f.bridge.mapLogicalPosition(f.snapshot, container, 2, BRIDGE_AFFINITY.upstream);
        const second = f.bridge.mapLogicalPosition(f.snapshot, container, 2, BRIDGE_AFFINITY.upstream);
        expect(first.ok && second.ok).toBe(true);
        expect((first as { node: Node }).node).toBe((second as { node: Node }).node);
    });

    test('a supplementary character maps back to the far side of the pair', () => {
        const f = project(SURROGATE);
        const text = at(f.root, [0, 0, 0, 0]);
        const container = blockAddress(f.identity, 0);

        coordinate(f.bridge.mapLogicalPosition(f.snapshot, container, 1, BRIDGE_AFFINITY.downstream),
            text, 1, container, 1);
        coordinate(f.bridge.mapLogicalPosition(f.snapshot, container, 2, BRIDGE_AFFINITY.downstream),
            text, 3, container, 2);
        // Offset 3 is the container's end. With upstream affinity the engine names the run, so the caret is the far
        // side of the pair; with downstream affinity it names no run, so the container's own child boundary is used.
        coordinate(f.bridge.mapLogicalPosition(f.snapshot, container, 3, BRIDGE_AFFINITY.upstream),
            text, 4, container, 3);
        coordinate(f.bridge.mapLogicalPosition(f.snapshot, container, 3, BRIDGE_AFFINITY.downstream),
            at(f.root, [0, 0]), 1, container, 3);
    });

    test('a grapheme-interior logical offset is refused, with the cluster bounds reported', () => {
        const f = project(COMBINING);
        const container = blockAddress(f.identity, 0);
        const result = f.bridge.mapLogicalPosition(f.snapshot, container, 1, BRIDGE_AFFINITY.downstream);
        if (result.ok) {
            throw new Error('the bridge fabricated a caret inside a grapheme cluster');
        }
        expect(result.code).toBe('positionUnmappable');
        expect(result.lowerBound).toBe(0);
        expect(result.upperBound).toBe(2);
        expect(result.delegatedCalls).toBe(1);
    });

    test('container boundaries around non-text inlines land on the container\'s child boundary', () => {
        const f = project(STRUCTURAL_INLINE);
        const paragraphElement = at(f.root, [0, 0]);
        const container = blockAddress(f.identity, 0);

        coordinate(f.bridge.mapLogicalPosition(f.snapshot, container, 0, BRIDGE_AFFINITY.downstream),
            at(f.root, [0, 0, 0, 0]), 0, container, 0);
        coordinate(f.bridge.mapLogicalPosition(f.snapshot, container, 1, BRIDGE_AFFINITY.downstream),
            paragraphElement, 1, container, 1);
        coordinate(f.bridge.mapLogicalPosition(f.snapshot, container, 2, BRIDGE_AFFINITY.upstream),
            paragraphElement, 2, container, 2);
        coordinate(f.bridge.mapLogicalPosition(f.snapshot, container, 3, BRIDGE_AFFINITY.upstream),
            paragraphElement, 3, container, 3);
        coordinate(f.bridge.mapLogicalPosition(f.snapshot, container, 4, BRIDGE_AFFINITY.upstream),
            at(f.root, [0, 0, 3, 0]), 1, container, 4);
        // Offset 0 with upstream affinity names no run, so it is the container's own leading child boundary.
        coordinate(f.bridge.mapLogicalPosition(f.snapshot, container, 0, BRIDGE_AFFINITY.upstream),
            paragraphElement, 0, container, 0);

        // The affinity-named run ends, where a run is adjacent.
        coordinate(f.bridge.mapLogicalPosition(f.snapshot, container, 1, BRIDGE_AFFINITY.upstream),
            at(f.root, [0, 0, 0, 0]), 1, container, 1);
        coordinate(f.bridge.mapLogicalPosition(f.snapshot, container, 3, BRIDGE_AFFINITY.downstream),
            at(f.root, [0, 0, 3, 0]), 0, container, 3);
    });

    test('a position the engine does not accept never becomes a DOM caret', () => {
        const f = project(HELLO);
        const container = blockAddress(f.identity, 0);
        for (const offset of [6, 999, -1, 1.5]) {
            refused(f.bridge.mapLogicalPosition(f.snapshot, container, offset, BRIDGE_AFFINITY.downstream),
                'invalidPosition');
        }
    });

    test('a container the projection does not address is refused, not snapped', () => {
        const f = project(TABLE);
        const table = address(f.identity, [...SECTION0, { container: 'blocks', index: 0 }]);
        refused(f.bridge.mapLogicalPosition(f.snapshot, table, 0, BRIDGE_AFFINITY.downstream),
            'outsideProjection');
    });

    test('a nested container resolves to the node inside it', () => {
        const f = project(TABLE);
        const cell = address(f.identity, [
            ...SECTION0,
            { container: 'blocks', index: 0 },
            { container: 'rows', index: 0 },
            { container: 'cells', index: 0 },
            { container: 'blocks', index: 0 },
        ]);

        coordinate(f.bridge.mapLogicalPosition(f.snapshot, cell, 2, BRIDGE_AFFINITY.downstream),
            at(f.root, [0, 0, 1, 0, 0, 0, 0, 0]), 2, cell, 2);
    });

    test('the returned node is always one this projection created', () => {
        const f = project(HELLO);
        const container = blockAddress(f.identity, 0);
        for (const offset of [0, 1, 2, 3, 4, 5]) {
            const result = f.bridge.mapLogicalPosition(f.snapshot, container, offset, BRIDGE_AFFINITY.downstream);
            if (!result.ok) {
                throw new Error('offset ' + offset + ' should be addressable: ' + result.reason);
            }
            expect(f.renderer.wasEverStamped(result.node)).toBe(true);
            expect(f.renderer.provenanceOf(result.node)!.addressable).toBe(true);
        }
    });
});

describe('empty paragraph caret affordance', () => {
    test('the affordance represents logical offset zero in both directions', () => {
        const f = project(EMPTY);
        const container = blockAddress(f.identity, 0);
        const affordance = at(f.root, [0, 0, 0]);

        coordinate(f.bridge.mapDomPosition(affordance, 0, BRIDGE_AFFINITY.downstream), affordance, 0, container, 0);
        coordinate(f.bridge.mapDomPosition(affordance, 0, BRIDGE_AFFINITY.upstream), affordance, 0, container, 0);
        coordinate(f.bridge.mapDomPosition(at(f.root, [0, 0]), 0, BRIDGE_AFFINITY.downstream),
            at(f.root, [0, 0]), 0, container, 0);

        coordinate(f.bridge.mapLogicalPosition(f.snapshot, container, 0, BRIDGE_AFFINITY.downstream),
            affordance, 0, container, 0);
        coordinate(f.bridge.mapLogicalPosition(f.snapshot, container, 0, BRIDGE_AFFINITY.upstream),
            affordance, 0, container, 0);

        refused(f.bridge.mapLogicalPosition(f.snapshot, container, 1, BRIDGE_AFFINITY.downstream),
            'invalidPosition');
        refused(f.bridge.mapDomPosition(affordance, 1, BRIDGE_AFFINITY.downstream), 'invalidPosition');
    });

    test('the affordance is presentation-only and stays out of the canonical document', () => {
        const f = project(EMPTY);
        const affordance = at(f.root, [0, 0, 0]) as HTMLElement;

        expect(affordance.textContent).toBe('');
        expect(affordance.getAttribute('aria-hidden')).toBe('true');
        expect(f.renderer.provenanceOf(affordance)!.kind).toBe('affordance');
        expect(f.renderer.provenanceOf(affordance)!.inlineIndex).toBe(-1);

        // The canonical snapshot is untouched: the empty block is still empty, and no placeholder character was authored.
        const serialized = loadDocument(JSON.stringify(flowDocument([paragraph('p1', [])])), null);
        expect(serialized.accepted).toBe(true);
        expect(f.snapshot.canonicalText().text.indexOf('\u200b')).toBe(-1);
    });

    test('the affordance is distinguishable from authored text and is counted in node accounting', () => {
        const f = project(EMPTY);
        const summary = f.bridge.indexSummary();
        expect(summary.available).toBe(true);
        // R1 F02: one container record, one addressable container element, one affordance node, no runs and no pair
        // entries, one retained child-slot entry (the affordance) and one cumulative-prefix entry (offset 0).
        expect(summary.containers).toBe(1);
        expect(summary.runs).toBe(0);
        expect(summary.addressableNodes).toBe(2);
        expect(summary.pairIndexEntries).toBe(0);
        expect(summary.slotEntries).toBe(1);
        expect(summary.prefixEntries).toBe(1);
        expect(summary.entriesUsed).toBe(5);
    });
});

describe('node ownership and projection lifecycle', () => {
    test('a renderer-owned node in the projection in force is accepted', () => {
        const f = project(HELLO);
        const result = f.bridge.mapDomPosition(at(f.root, [0, 0, 0, 0]), 2, BRIDGE_AFFINITY.downstream);
        expect(result.ok).toBe(true);
    });

    test('a foreign node is refused even after it is injected inside the projected root', () => {
        const f = project(HELLO);
        const foreign = document.createElement('span');
        refused(f.bridge.mapDomPosition(foreign, 0, BRIDGE_AFFINITY.downstream), 'outsideProjection');

        at(f.root, [0, 0]).appendChild(foreign);
        refused(f.bridge.mapDomPosition(foreign, 0, BRIDGE_AFFINITY.downstream), 'outsideProjection');
    });

    test('root containment alone is not ownership: a disconnected current-generation node is refused', () => {
        const f = project(HELLO);
        const paragraphElement = at(f.root, [0, 0]) as HTMLElement;
        const wrapper = at(f.root, [0, 0, 0]) as HTMLElement;
        const text = at(f.root, [0, 0, 0, 0]);
        expect(f.bridge.mapDomPosition(text, 2, BRIDGE_AFFINITY.downstream).ok).toBe(true);

        paragraphElement.removeChild(wrapper);
        const result = f.bridge.mapDomPosition(text, 2, BRIDGE_AFFINITY.downstream);
        if (result.ok) {
            throw new Error('a disconnected node was accepted');
        }
        // The node keeps its provenance, but it no longer descends from the root in force (PO-04).
        expect(result.code).toBe('outsideProjection');
        // The container's child-slot table and the DOM now disagree, which is reported rather than repaired.
        expect(codeOf(f.bridge.mapDomPosition(paragraphElement, 0, BRIDGE_AFFINITY.downstream)))
            .toBe('projectionStale');
    });

    test('a node from a superseded projection is stale, not merely foreign', () => {
        const f = project(HELLO);
        const text = at(f.root, [0, 0, 0, 0]);
        const previous = f.renderer.projectionId();

        const refreshed = reproject(f, f.snapshot);
        f.bridge.attach(f.snapshot, refreshed);

        expect(f.renderer.projectionId()).toBe(previous + 1);
        const result = f.bridge.mapDomPosition(text, 2, BRIDGE_AFFINITY.downstream);
        expect(codeOf(result)).toBe('staleNode');
    });

    test('a caller-supplied generation handle that no longer matches is refused', () => {
        const f = project(HELLO);
        const text = at(f.root, [0, 0, 0, 0]);
        const current = f.renderer.projectionId();

        expect(f.bridge.mapDomPosition(text, 2, BRIDGE_AFFINITY.downstream, current).ok).toBe(true);
        expect(codeOf(f.bridge.mapDomPosition(text, 2, BRIDGE_AFFINITY.downstream, current - 1)))
            .toBe('staleGeneration');
        expect(codeOf(f.bridge.mapLogicalPosition(f.snapshot, blockAddress(f.identity, 0), 2,
            BRIDGE_AFFINITY.downstream, current - 1))
            ).toBe('staleGeneration');
    });

    test('a stale snapshot handle is refused distinctly from a stale node', () => {
        const first = project(HELLO);
        const second = project(ADJACENT);

        const result = second.bridge.mapLogicalPosition(first.snapshot, blockAddress(first.identity, 0), 2,
            BRIDGE_AFFINITY.downstream);
        expect(codeOf(result)).toBe('snapshotStale');
    });

    test('a refused document replacement preserves the projection, the index and every handle', () => {
        const made = snapshotOf(HELLO);
        const allowances = allowancesOf(null).allowances;
        const renderer = new FlowRenderer(allowances);
        const bridge = new CoordinateBridge(ENGINE, renderer, allowances);
        const first = renderer.render(made.snapshot);
        document.body.appendChild(first.root as HTMLElement);
        attached.push(first.root as HTMLElement);
        bridge.attach(made.snapshot, first);
        const text = at(first.root as HTMLElement, [0, 0, 0, 0]);

        // A document this projection may not render: the node allowance is far too small.
        const tight = new FlowRenderer({ maxProjectedNodes: 1 });
        const big = snapshotOf(THREE_PAIRS);
        const refusedRender = tight.render(big.snapshot);
        expect(refusedRender.ok).toBe(false);

        // Nothing about the session moved, because the bridge was never told about the failed build.
        expect(bridge.mapDomPosition(text, 2, BRIDGE_AFFINITY.downstream).ok).toBe(true);
        expect(bridge.indexSummary().available).toBe(true);
        expect(bridge.indexSummary().generation).toBe(renderer.projectionId());
    });

    test('a successful unrelated replacement releases the previous generation\'s index', () => {
        const f = project(HELLO);
        const text = at(f.root, [0, 0, 0, 0]);
        const oldGeneration = f.bridge.indexSummary().generation;

        const made = snapshotOf(ADJACENT);
        const replacement = reproject(f, made.snapshot);
        f.bridge.attach(made.snapshot, replacement);

        expect(f.bridge.indexSummary().generation).toBe(oldGeneration + 1);
        expect(codeOf(f.bridge.mapDomPosition(text, 2, BRIDGE_AFFINITY.downstream))).toBe('staleNode');
    });

    test('repeated projection does not accumulate retained indexes', () => {
        const f = project(HELLO);
        const shapes: string[] = [];
        for (let round = 0; round < 5; round += 1) {
            const outcome = reproject(f, f.snapshot);
            f.bridge.attach(f.snapshot, outcome);
            const summary = f.bridge.indexSummary();
            expect(summary.available).toBe(true);
            shapes.push(JSON.stringify([summary.containers, summary.runs, summary.addressableNodes,
                summary.pairIndexEntries, summary.entriesUsed]));
        }
        expect(new Set(shapes).size).toBe(1);
        // R1 F02: 3 addressable nodes + 1 container record + 1 run record + 1 child-slot entry + 2 prefix entries = 8.
        expect(shapes[0]).toBe('[1,1,3,0,8]');
    });

    test('disposal releases every generation-scoped resource', () => {
        const f = project(HELLO);
        const text = at(f.root, [0, 0, 0, 0]);
        f.bridge.detach();

        expect(codeOf(f.bridge.mapDomPosition(text, 2, BRIDGE_AFFINITY.downstream))).toBe('sessionDisposed');
        expect(codeOf(f.bridge.mapLogicalPosition(f.snapshot, blockAddress(f.identity, 0), 2,
            BRIDGE_AFFINITY.downstream))).toBe('sessionDisposed');
        expect(f.bridge.indexSummary().available).toBe(false);

        // Re-attaching after disposal establishes a working index again.
        const outcome = reproject(f, f.snapshot);
        f.bridge.attach(f.snapshot, outcome);
        expect(f.bridge.mapDomPosition(f.renderer.elementOf(blockAddress(f.identity, 0))!.childNodes[0]
            .childNodes[0] as Node, 2, BRIDGE_AFFINITY.downstream).ok).toBe(true);
    });
});

describe('projection-wide resource accounting', () => {
    test('the closed inventory is charged against one aggregate allowance', () => {
        const f = project(THREE_PAIRS, { maxBridgeIndexEntries: 21 });
        const summary = f.bridge.indexSummary();
        expect(summary.available).toBe(true);
        expect(summary.containers).toBe(1);
        expect(summary.runs).toBe(3);
        expect(summary.addressableNodes).toBe(7);
        expect(summary.pairIndexEntries).toBe(3);
        expect(summary.slotEntries).toBe(3);
        expect(summary.prefixEntries).toBe(4);
        // R1 F02: the aggregate grew from 14 to 21 because the retained child-slot and cumulative-prefix entries are
        // now accounted for explicitly rather than being assumed to be covered by the other four kinds.
        expect(summary.entriesUsed).toBe(21);
        expect(summary.entryAllowance).toBe(21);
    });

    test('one entry less than the aggregate inventory refuses the whole index', () => {
        const f = project(THREE_PAIRS, { maxBridgeIndexEntries: 20 });
        const summary = f.bridge.indexSummary();
        expect(summary.available).toBe(false);
        expect(summary.code).toBe('oversizeProjection');
        expect(summary.reason).toBe('aggregateIndexBudgetExceeded');
        expect(summary.countedEntries).toBe(21);
        expect(codeOf(f.bridge.mapDomPosition(at(f.root, [0, 0, 0, 0]), 1, BRIDGE_AFFINITY.downstream)))
            .toBe('oversizeProjection');
    });

    test('each run is individually valid where the aggregate is not', () => {
        // The same three runs, each with a per-run allowance that comfortably covers it on its own.
        for (const run of ['A\ud83d\ude0dB', 'C\ud83d\ude0dD', 'E\ud83d\ude0dF']) {
            const alone = buildOffsetMap(run, { maxBridgeIndexEntries: 2, maxConversionSteps: 4096 });
            expect(alone.ok).toBe(true);
        }
        // Together they need 21 entries, so an aggregate of 20 refuses the projection.
        expect(project(THREE_PAIRS, { maxBridgeIndexEntries: 20 }).bridge.indexSummary().available).toBe(false);
    });

    test('the refusal is discovered before any oversized allocation', () => {
        const f = project(THREE_PAIRS, { maxBridgeIndexEntries: 13 });
        const summary = f.bridge.indexSummary();
        // No partial index is retained: the counts are zero, not a short count.
        expect(summary.containers).toBe(0);
        expect(summary.runs).toBe(0);
        expect(summary.addressableNodes).toBe(0);
        expect(summary.pairIndexEntries).toBe(0);
        expect(summary.entriesUsed).toBe(0);
    });

    test('an index refusal leaves the read-only document viewable', () => {
        const f = project(HELLO, { maxBridgeIndexEntries: 4 });
        expect(f.bridge.indexSummary().available).toBe(false);
        expect(at(f.root, [0, 0]).textContent).toBe('Hello');
        expect(f.renderer.elementOf(blockAddress(f.identity, 0)) === null).toBe(false);

        const result = f.bridge.mapDomPosition(at(f.root, [0, 0, 0, 0]), 2, BRIDGE_AFFINITY.downstream);
        expect(codeOf(result)).toBe('oversizeProjection');
        // The reason names why the index was refused, so a developer control can report it without exposing the index.
        expect(reasonOf(result)).toBe('coordinate-index-unavailable:aggregateIndexBudgetExceeded');
    });

    test('one conversion allowance covers the whole conversion, not each stage', () => {
        // R1-01 (inherited assertion, updated): the text-divergence scan is no longer part of the per-conversion inventory,
        // because the whole-projection text proof is established when the projection is prepared and reused inside the
        // generation. The charged inventory for 'Hello' is therefore provenance lookup 1, root attachment 1, ancestor walk
        // 4 (text, run wrapper, block, section), container lookup 1, run lookup 1, run integrity 7, projected-root host
        // relationship 1, generation proof reuse 1 = 17. 'Hello' is BMP-only, so the offset map costs no comparison.
        const exact = project(HELLO, { maxConversionSteps: 17 });
        const result = exact.bridge.mapDomPosition(at(exact.root, [0, 0, 0, 0]), 2, BRIDGE_AFFINITY.downstream);
        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.steps).toBe(17);
            // Inherited assertion, updated (R1-01): the canonical text read is no longer a per-conversion delegated call,
            // so only the canonical position query remains.
            expect(result.delegatedCalls).toBe(1);
        }

        // R1-01 (inherited assertion, updated): the refusal is reported at the point the reserved work would not fit, not
        // after the whole conversion has run. The generation proof reuse is the last step, so an allowance of 16 stops the
        // conversion there with the map and the engine never reached.
        const short = project(HELLO, { maxConversionSteps: 16 });
        const refusedConversion = short.bridge.mapDomPosition(at(short.root, [0, 0, 0, 0]), 2,
            BRIDGE_AFFINITY.downstream);
        expect(codeOf(refusedConversion)).toBe('oversizeProjection');
        expect(reasonOf(refusedConversion)).toBe('conversionBudgetExceeded');
        if (!refusedConversion.ok) {
            expect(refusedConversion.steps).toBe(16);
            expect(refusedConversion.limit).toBe(16);
            // Inherited assertion, updated (R1-01): no delegated call happens before this refusal.
            expect(refusedConversion.delegatedCalls).toBe(0);
        }
    });

    test('the map\'s comparisons are charged into the same budget as the bridge\'s own work', () => {
        // R1-01 (inherited assertion, updated): the map is handed the allowance remaining in the same budget as the bridge's
        // own work, and its worst-case comparison count is reserved before the search runs. 'A😀B' has one pair, so the
        // search's worst case is one comparison: 1 + 1 + 4 + 1 + 1 + 7 + 1 + 1 + 1 = 18.
        const f = project(SURROGATE, { maxConversionSteps: 18 });
        const result = f.bridge.mapDomPosition(at(f.root, [0, 0, 0, 0]), 3, BRIDGE_AFFINITY.downstream);
        expect(result.ok).toBe(true);
        expect(result.steps).toBe(18);

        // The map stage is where this one runs out, which proves the budget is shared rather than restarted per stage.
        const short = project(SURROGATE, { maxConversionSteps: 17 });
        const refused = short.bridge.mapDomPosition(at(short.root, [0, 0, 0, 0]), 3,
            BRIDGE_AFFINITY.downstream);
        expect(reasonOf(refused)).toBe('conversionBudgetExceeded');
        if (!refused.ok) {
            expect(refused.steps).toBe(17);
            expect(refused.limit).toBe(17);
            // Inherited assertion, updated (R1-01): the map's own comparison is what the allowance runs out on, before
            // any delegated call.
            expect(refused.delegatedCalls).toBe(0);
        }
    });

    test('the bridge consumes the session\'s own fault-free effective allowance record', () => {
        const resolved = allowancesOf(null).allowances;
        const renderer = new FlowRenderer(resolved);
        expect(() => new CoordinateBridge(ENGINE, renderer, { maxBridgeIndexEntries: 10 } as PresentationAllowances))
            .toThrow(Error);
        expect(() => new CoordinateBridge(ENGINE, renderer, {
            // An invalid value reaches the bridge as an unresolved record with faults, which is the unnoticed default
            // substitution C03 forbids.
            maxBridgeIndexEntries: 'not a number',
        } as unknown as PresentationAllowances)).toThrow(Error);
        expect(() => new CoordinateBridge({ loadDocument } as unknown as typeof ENGINE, renderer, resolved))
            .toThrow(Error);
        expect(() => new CoordinateBridge(ENGINE, renderer, resolved)).not.toThrow();
    });

    // P.4.2a WP9: the inventory grows from ten to fifteen because the milestone registers five browser-local navigation
    // gates. WE-M1.4-P.4.2a-R1 (F-P42a-04) adds a sixteenth, `maxNavigationLineGroupComparisons`, which bounds the visual
    // line grouping work that previously fell outside every allowance. WE-M1.4-P.4.2b adds a seventeenth,
    // `maxCompositionTextUnits`, which bounds the temporary text one composition session retains - the directive requires
    // typed exhaustion rather than silent truncation, and an allowance is what makes exhaustion a decidable question.
    // WE-M1.4-P.4.3 §6 adds an eighteenth, `maxPerformanceSamples`, which bounds the stage samples the performance
    // inspector retains. The directive requires that repeated editing cannot accumulate measurement data, and an
    // allowance is what makes that bound a reviewed figure a development host may narrow rather than a constant.
    // This is a structural fact about the record: no inherited allowance moved, and the bridge still enforces the same
    // index and conversion gates it did when P.2b closed.
    test('the allowance inventory has eighteen keys', () => {
        expect(PRESENTATION_ALLOWANCE_KEYS.length).toBe(18);
    });
});

describe('the session publishes bounded coordinate conversion', () => {
    test('a session conversion round-trips through the engine\'s own coordinates', () => {
        const session = new EditorSession(ENGINE, { maxBridgeIndexEntries: 200 });
        const opened = session.open(JSON.stringify(HELLO));
        expect(opened.ok).toBe(true);

        const root = session.projectedRoot()!;
        document.body.appendChild(root);
        attached.push(root);
        const text = at(root, [0, 0, 0, 0]);
        const container = blockAddress(session.summary().snapshotIdentity!, 0);

        const forward = session.mapDomPosition(text, 2, BRIDGE_AFFINITY.downstream);
        expect(forward.ok).toBe(true);
        if (!forward.ok) {
            throw new Error(forward.code + ' ' + forward.reason);
        }
        expect(forward.logicalOffset).toBe(2);
        expect(forward.container).toEqual(container);

        const back = session.mapLogicalPosition(container, 2, BRIDGE_AFFINITY.upstream);
        expect(back.ok).toBe(true);
        if (!back.ok) {
            throw new Error(back.code + ' ' + back.reason);
        }
        expect(back.node).toBe(text);
        expect(back.domOffset).toBe(2);

        const summary = session.coordinateIndexSummary();
        expect(summary!.available).toBe(true);
        // R1 F02 (inherited assertion, updated): the retained inventory now counts child-slot and cumulative-prefix entries
        // alongside container, node-association, run and pair-index entries. 'Hello' projects one container (1 record + 3
        // retained node associations: the block element, the run wrapper and its text node + 1 child slot + 2 prefix entries)
        // and one text run (1 record + 0 pair entries) = 8.
        expect(summary!.entriesUsed).toBe(8);
        expect(summary!.slotEntries).toBe(1);
        expect(summary!.prefixEntries).toBe(2);

        session.dispose();
        expect(codeOf(session.mapDomPosition(text, 2, BRIDGE_AFFINITY.downstream))).toBe('sessionDisposed');
        expect(codeOf(session.mapLogicalPosition(container, 2, BRIDGE_AFFINITY.downstream)))
            .toBe('sessionDisposed');
    });

    test('the session supplies its own snapshot, so a caller never transports an engine handle', () => {
        const session = new EditorSession(ENGINE, { maxBridgeIndexEntries: 200 });
        session.open(JSON.stringify(HELLO));
        const root = session.projectedRoot();
        if (root !== null) {
            document.body.appendChild(root);
            attached.push(root);
        }
        const container = blockAddress(session.summary().snapshotIdentity!, 0);

        // A foreign address from the same shape of path is still refused by the engine, not by a DOM guess.
        const other = snapshotOf(ADJACENT);
        expect(codeOf(session.mapLogicalPosition(blockAddress(other.identity, 0), 2, BRIDGE_AFFINITY.downstream)))
            .toBe('snapshotStale');
    });
});

describe('no document text crosses the bridge', () => {
    test('conversion results and index summaries carry scalars, nodes and addresses only', () => {
        const f = project(HELLO);
        const summary = f.bridge.indexSummary();
        const accepted = f.bridge.mapDomPosition(at(f.root, [0, 0, 0, 0]), 2, BRIDGE_AFFINITY.downstream);
        const refusal = f.bridge.mapDomPosition(at(f.root, [0, 0, 0, 0]), 9, BRIDGE_AFFINITY.downstream);

        for (const report of [summary, accepted, refusal]) {
            const record = report as unknown as Record<string, unknown>;
            for (const [key, value] of Object.entries(record)) {
                if (typeof value === 'string') {
                    // No authored text, and no serialized DOM or index, may appear in a developer report.
                    expect(value.indexOf('Hello')).toBe(-1);
                    expect(value.indexOf('[object')).toBe(-1);
                }
                // The only nested value permitted anywhere is the container address, which is two scalars and a
                // path of {container, index} pairs. Arrays here are the bounded fault lists, which are strings.
                if (typeof value === 'object' && value !== null) {
                    if (key === 'node') {
                        // The one DOM value a conversion may carry is the node it resolved, and it must be a node this
                        // projection created - never a node the caller supplied or one the projection made up.
                        expect(f.renderer.wasEverStamped(value as Node)).toBe(true);
                    } else if (key === 'container') {
                        const container = value as SnapshotAddress;
                        expect(typeof container.snapshotId).toBe('string');
                        for (const step of container.path) {
                            expect(typeof step.container).toBe('string');
                            expect(Number.isSafeInteger(step.index)).toBe(true);
                        }
                    } else if (Array.isArray(value)) {
                        for (const item of value as unknown[]) {
                            expect(typeof item).toBe('string');
                        }
                    } else {
                        throw new Error('the report exposes a nested object at ' + key);
                    }
                }
            }
        }

        // Nothing in the summary is a function, so no caller can reach document text through it.
        for (const [key, value] of Object.entries(summary as unknown as Record<string, unknown>)) {
            expect(typeof value !== 'function').toBe(true);
        }
        expect(summary.faults).toEqual([]);
    });
});

// ============================================================================
// WE-M1.4-P.2b-R1: coordinate bridge correctness and resource closure.
//
// The figures below are authored from the charged-operation inventory and the retained-index inventory formula published
// in bridge.ts's header, not read off a run: each step count is the sum of the published per-stage charges for that
// branch, and each entry count is the sum of the published per-kind inventory for that fixture. A refusal figure is the
// work spent at the point the next reservation would not fit, which is what makes the bounded-execution evidence
// independent of the counter it reports (directive section 2, verification).
// ============================================================================

// Six runs in one paragraph: the per-container tables, not any single run, are what the aggregate must cover. The marks
// alternate so the canonical layer never merges two adjacent runs into one.
const SIX_RUNS = flowDocument([paragraph('p1', [
    { text: 'a', marks: ['bold'] },
    { text: 'b' },
    { text: 'c', marks: ['bold'] },
    { text: 'd' },
    { text: 'e', marks: ['bold'] },
    { text: 'f' },
])]);

// A paragraph made only of non-text inlines: every occurrence takes a child-slot and a prefix entry while contributing
// no run record and no addressable node of its own.
function inlineBreaks(count: number): object {
    const content: object[] = [];
    for (let index = 0; index < count; index += 1) {
        content.push(index % 2 === 0 ? { type: 'lineBreak' } : { type: 'tab' });
    }
    return flowDocument([paragraph('p1', content)]);
}

const MANY12 = inlineBreaks(12);
const WIDE40 = inlineBreaks(40);

// Three separately valid containers, each individually affordable.
const THREE = flowDocument([
    paragraph('p1', [{ text: 'Hello' }]),
    paragraph('p2', [{ text: 'Hello' }]),
    paragraph('p3', [{ text: 'Hello' }]),
]);

interface Branch {
    label: string;
    document: object;
    direction: 'dom' | 'logical';
    convert: (fixture: Fixture) => BridgeConversion;
    steps: number;
    /** Delegated calls the successful branch makes (CP0-A: one more when a text run's canonical text is re-read). */
    delegated: number;
    /** Delegated calls the same branch has made when it is refused one step below its cost. */
    refusalDelegated: number;
}

// One row per distinct successful coordinate branch, in each direction. `steps` is that branch's whole charged cost, so
// the rows are exercised at exactly that allowance, one above it and one below it.
const BRANCHES: Branch[] = [
    {
        label: 'DOM: interior of a text node',
        document: HELLO,
        direction: 'dom',
        steps: 17,
        delegated: 1,
        refusalDelegated: 0,
        convert: (f) => f.bridge.mapDomPosition(at(f.root, [0, 0, 0, 0]), 2, BRIDGE_AFFINITY.downstream),
    },
    {
        label: 'DOM: the start boundary of a run wrapper',
        document: HELLO,
        direction: 'dom',
        steps: 16,
        delegated: 1,
        refusalDelegated: 0,
        convert: (f) => f.bridge.mapDomPosition(at(f.root, [0, 0, 0]), 0, BRIDGE_AFFINITY.downstream),
    },
    {
        label: 'DOM: the end boundary of a run wrapper',
        document: HELLO,
        direction: 'dom',
        steps: 16,
        delegated: 1,
        refusalDelegated: 0,
        convert: (f) => f.bridge.mapDomPosition(at(f.root, [0, 0, 0]), 1, BRIDGE_AFFINITY.downstream),
    },
    {
        label: 'DOM: a container boundary before the first child',
        document: HELLO,
        direction: 'dom',
        steps: 12,
        delegated: 1,
        refusalDelegated: 0,
        convert: (f) => f.bridge.mapDomPosition(at(f.root, [0, 0]), 0, BRIDGE_AFFINITY.downstream),
    },
    {
        label: 'DOM: a container boundary after the last child',
        document: HELLO,
        direction: 'dom',
        steps: 8,
        delegated: 1,
        refusalDelegated: 0,
        convert: (f) => f.bridge.mapDomPosition(at(f.root, [0, 0]), 1, BRIDGE_AFFINITY.downstream),
    },
    {
        label: 'DOM: the empty container\'s caret affordance',
        document: EMPTY,
        direction: 'dom',
        steps: 10,
        delegated: 1,
        refusalDelegated: 0,
        convert: (f) => f.bridge.mapDomPosition(at(f.root, [0, 0, 0]), 0, BRIDGE_AFFINITY.downstream),
    },
    {
        label: 'DOM: a text node whose map must search past a surrogate pair',
        document: SURROGATE,
        direction: 'dom',
        steps: 18,
        delegated: 1,
        refusalDelegated: 0,
        convert: (f) => f.bridge.mapDomPosition(at(f.root, [0, 0, 0, 0]), 3, BRIDGE_AFFINITY.downstream),
    },
    {
        label: 'DOM: the second of two adjacent runs',
        document: ADJACENT,
        direction: 'dom',
        steps: 17,
        delegated: 1,
        refusalDelegated: 0,
        convert: (f) => f.bridge.mapDomPosition(at(f.root, [0, 0, 1, 0]), 1, BRIDGE_AFFINITY.downstream),
    },
    {
        label: 'DOM: a container boundary beside an atomic inline item',
        document: ATOMIC,
        direction: 'dom',
        steps: 12,
        delegated: 1,
        refusalDelegated: 0,
        convert: (f) => f.bridge.mapDomPosition(at(f.root, [0, 0]), 1, BRIDGE_AFFINITY.downstream),
    },
    {
        label: 'DOM: a container boundary beside a line break',
        document: STRUCTURAL_INLINE,
        direction: 'dom',
        steps: 12,
        delegated: 1,
        refusalDelegated: 0,
        convert: (f) => f.bridge.mapDomPosition(at(f.root, [0, 0]), 1, BRIDGE_AFFINITY.downstream),
    },
    {
        label: 'DOM: a text node inside a nested supported container',
        document: TABLE,
        direction: 'dom',
        steps: 21,
        delegated: 1,
        refusalDelegated: 0,
        convert: (f) => f.bridge.mapDomPosition(at(f.root, [0, 0, 1, 0, 0, 0, 0, 0]), 2, BRIDGE_AFFINITY.downstream),
    },
    {
        label: 'DOM: a boundary resolved through a non-text occurrence',
        document: MANY12,
        direction: 'dom',
        steps: 12,
        delegated: 1,
        refusalDelegated: 0,
        convert: (f) => f.bridge.mapDomPosition(at(f.root, [0, 0]), 6, BRIDGE_AFFINITY.downstream),
    },
    {
        label: 'logical: an interior offset of a text run',
        document: HELLO,
        direction: 'logical',
        steps: 18,
        delegated: 1,
        refusalDelegated: 1,
        convert: (f) => f.bridge.mapLogicalPosition(f.snapshot, blockAddress(f.identity, 0), 2,
            BRIDGE_AFFINITY.downstream),
    },
    {
        label: 'logical: the container\'s own start offset',
        document: HELLO,
        direction: 'logical',
        steps: 18,
        delegated: 1,
        refusalDelegated: 1,
        convert: (f) => f.bridge.mapLogicalPosition(f.snapshot, blockAddress(f.identity, 0), 0,
            BRIDGE_AFFINITY.downstream),
    },
    {
        label: 'logical: a container end boundary',
        document: HELLO,
        direction: 'logical',
        steps: 12,
        delegated: 1,
        refusalDelegated: 1,
        convert: (f) => f.bridge.mapLogicalPosition(f.snapshot, blockAddress(f.identity, 0), 5,
            BRIDGE_AFFINITY.downstream),
    },
    {
        label: 'logical: the empty container\'s only offset',
        document: EMPTY,
        direction: 'logical',
        steps: 11,
        delegated: 1,
        refusalDelegated: 1,
        convert: (f) => f.bridge.mapLogicalPosition(f.snapshot, blockAddress(f.identity, 0), 0,
            BRIDGE_AFFINITY.downstream),
    },
    {
        label: 'logical: an offset whose map conversion crosses a surrogate pair',
        document: SURROGATE,
        direction: 'logical',
        steps: 19,
        delegated: 1,
        refusalDelegated: 1,
        convert: (f) => f.bridge.mapLogicalPosition(f.snapshot, blockAddress(f.identity, 0), 2,
            BRIDGE_AFFINITY.downstream),
    },
    {
        label: 'logical: an equivalent boundary between two adjacent runs',
        document: ADJACENT,
        direction: 'logical',
        steps: 18,
        delegated: 1,
        refusalDelegated: 1,
        convert: (f) => f.bridge.mapLogicalPosition(f.snapshot, blockAddress(f.identity, 0), 2,
            BRIDGE_AFFINITY.downstream),
    },
    {
        label: 'logical: a boundary beside an atomic inline item',
        document: ATOMIC,
        direction: 'logical',
        steps: 17,
        delegated: 1,
        refusalDelegated: 1,
        convert: (f) => f.bridge.mapLogicalPosition(f.snapshot, blockAddress(f.identity, 0), 1,
            BRIDGE_AFFINITY.downstream),
    },
    {
        label: 'logical: a boundary beside a line break',
        document: STRUCTURAL_INLINE,
        direction: 'logical',
        steps: 19,
        delegated: 1,
        refusalDelegated: 1,
        convert: (f) => f.bridge.mapLogicalPosition(f.snapshot, blockAddress(f.identity, 0), 2,
            BRIDGE_AFFINITY.downstream),
    },
    {
        label: 'logical: an offset that needs a wide child-slot scan',
        document: MANY12,
        direction: 'logical',
        steps: 34,
        delegated: 1,
        refusalDelegated: 1,
        convert: (f) => f.bridge.mapLogicalPosition(f.snapshot, blockAddress(f.identity, 0), 12,
            BRIDGE_AFFINITY.downstream),
    },
    {
        label: 'logical: an offset in a nested supported container',
        document: QUOTE,
        direction: 'logical',
        steps: 19,
        delegated: 1,
        refusalDelegated: 1,
        convert: (f) => f.bridge.mapLogicalPosition(f.snapshot, address(f.identity, [
            { container: 'sections', index: 0 },
            { container: 'blocks', index: 0 },
            { container: 'blocks', index: 0 },
        ]), 2, BRIDGE_AFFINITY.downstream),
    },
    {
        label: 'logical: an offset in a nested table cell',
        document: TABLE,
        direction: 'logical',
        steps: 22,
        delegated: 1,
        refusalDelegated: 1,
        convert: (f) => f.bridge.mapLogicalPosition(f.snapshot, address(f.identity, [
            { container: 'sections', index: 0 },
            { container: 'blocks', index: 0 },
            { container: 'rows', index: 0 },
            { container: 'cells', index: 0 },
            { container: 'blocks', index: 0 },
        ]), 2, BRIDGE_AFFINITY.downstream),
    },
];

describe('R1 F01: one conversion-work budget, reserved before the work it covers', () => {
    test('every distinct successful branch is affordable at exactly its own charged cost', () => {
        for (const branch of BRANCHES) {
            const f = project(branch.document, { maxConversionSteps: branch.steps });
            const result = branch.convert(f);
            if (!result.ok) {
                throw new Error(branch.label + ' was refused at its exact allowance: ' + result.code + ' ' + result.reason);
            }
            expect(result.steps, branch.label).toBe(branch.steps);
            // Inherited assertion, updated (CP0-A): the original formula was a constant 1, because the allowance
            // bounds browser work only and the engine is consulted exactly once either way. The canonical text
            // read that now proves a run's exact text is a second delegated call on every branch that resolves a
            // text run, so the expectation is recorded per branch.
            expect(result.delegatedCalls, branch.label).toBe(branch.delegated);
        }
    });

    test('one step more than a branch needs changes nothing about the coordinate it produces', () => {
        for (const branch of BRANCHES) {
            const f = project(branch.document, { maxConversionSteps: branch.steps + 1 });
            const result = branch.convert(f);
            if (!result.ok) {
                throw new Error(branch.label + ' was refused one step above its charged cost: ' + result.code + ' '
                    + result.reason);
            }
            expect(result.steps).toBe(branch.steps);
        }
    });

    test('one step less than a branch needs refuses it, and the refusal is reached while the work is still in progress', () => {
        const probe: string[] = [];
        for (const branch of BRANCHES) {
            const f = project(branch.document, { maxConversionSteps: branch.steps - 1 });
            const result = branch.convert(f);
            if (result.ok) {
                throw new Error(branch.label + ' produced a coordinate on one step less than its charged cost');
            }
            expect(result.code).toBe('oversizeProjection');
            expect(result.reason).toBe('conversionBudgetExceeded');
            expect(result.limit).toBe(branch.steps - 1);
            // The reported work never exceeds the allowance, so the conversion stopped at a reservation rather than
            // running to completion and being caught afterwards by the defensive gate alone.
            expect(result.steps).toBeLessThanOrEqual(branch.steps - 1);
            // Inherited assertion, updated (CP0-A): the original formula named the single engine call, which a
            // DOM-to-logical refusal had not yet reached and a logical-to-DOM refusal had. The canonical text read
            // (CP0-A) is a second delegated call that happens before the engine is consulted, so the expectation is
            // now recorded per branch.
            expect(result.delegatedCalls, branch.label).toBe(branch.refusalDelegated);
        }
    });

    test('the allowance does not describe canonical engine work or wall-clock latency', () => {
        // The same coordinate at three different allowances costs the same browser steps and makes the same delegated
        // calls, so the allowance bounds neither the engine's work nor elapsed time (directive section 2). The one
        // delegated call is the canonical position query; the whole-projection text proof (R1-01) was charged when
        // the projection was prepared, so a conversion inside a proved generation never re-reads the canonical text.
        for (const allowance of [17, 64, 4096]) {
            const f = project(HELLO, { maxConversionSteps: allowance });
            const result = f.bridge.mapDomPosition(at(f.root, [0, 0, 0, 0]), 2, BRIDGE_AFFINITY.downstream);
            if (!result.ok) {
                throw new Error('a generous allowance must not change the outcome: ' + result.code + ' ' + result.reason);
            }
            expect(result.steps).toBe(17);
            expect(result.delegatedCalls).toBe(1);
        }
    });

    test('a remaining allowance of zero is representable rather than replaced by the configured default', () => {
        // 'A😀B' spends 17 steps before the offset map is consulted, so an allowance of 17 leaves the map exactly zero
        // comparisons. Zero has to mean zero: substituting the default of 4,096 would let this conversion succeed.
        const zero = project(SURROGATE, { maxConversionSteps: 17 });
        const refused = zero.bridge.mapDomPosition(at(zero.root, [0, 0, 0, 0]), 3, BRIDGE_AFFINITY.downstream);
        expect(codeOf(refused)).toBe('oversizeProjection');
        if (!refused.ok) {
            expect(refused.steps).toBe(17);
            expect(refused.limit).toBe(17);
            expect(refused.delegatedCalls).toBe(0);
        }

        // One comparison more is affordable, which is what proves the refusal above was the map's own zero allowance
        // rather than a silently widened one.
        const one = project(SURROGATE, { maxConversionSteps: 18 });
        coordinate(one.bridge.mapDomPosition(at(one.root, [0, 0, 0, 0]), 3, BRIDGE_AFFINITY.downstream),
            at(one.root, [0, 0, 0, 0]), 3, blockAddress(one.identity, 0), 2);
    });

    test('a wide container is refused while its child-slot scan is still in progress', () => {
        // The independent bounded-execution evidence for the scan. One paragraph carrying 40 line breaks and tabs: the
        // child-slot scan is the only stage that can make this conversion expensive, and it charges two steps per slot.
        const f = project(WIDE40, { maxConversionSteps: 64 });
        const container = blockAddress(f.identity, 0);
        const short = f.bridge.mapLogicalPosition(f.snapshot, container, 40, BRIDGE_AFFINITY.downstream);
        expect(codeOf(short)).toBe('oversizeProjection');
        if (!short.ok) {
            expect(short.reason).toBe('conversionBudgetExceeded');
            expect(short.steps).toBe(64);
            expect(short.limit).toBe(64);
        }

        // Substituting a foreign child at the last slot leaves the refusal unchanged at this allowance, because the scan
        // stopped long before reaching it.
        const paragraphElement = at(f.root, [0, 0]) as HTMLElement;
        paragraphElement.replaceChild(document.createElement('div'), paragraphElement.childNodes[39]);
        const stillShort = f.bridge.mapLogicalPosition(f.snapshot, container, 40, BRIDGE_AFFINITY.downstream);
        expect(codeOf(stillShort)).toBe('oversizeProjection');
        if (!stillShort.ok) {
            expect(stillShort.steps).toBe(64);
        }

        // With the scan allowed to run to that slot, the very same damage is reported as divergence. The refusal kind,
        // not the steps counter, is what shows the scan actually was bounded.
        const deep = project(WIDE40);
        const deepParagraph = at(deep.root, [0, 0]) as HTMLElement;
        deepParagraph.replaceChild(document.createElement('div'), deepParagraph.childNodes[39]);
        const diverged = deep.bridge.mapLogicalPosition(deep.snapshot, blockAddress(deep.identity, 0), 40,
            BRIDGE_AFFINITY.downstream);
        expect(codeOf(diverged)).toBe('projectionStale');
        expect(reasonOf(diverged)).toContain('container-child-foreign');
    });

    test('a run too long to prove is refused unproved rather than reported as damaged', () => {
        // The text-divergence scan is reserved in full before it starts. At an allowance that cannot cover the scan of
        // 'Hello', nothing is known about the projection's health, and it must not be reported as divergence.
        const f = project(HELLO, { maxConversionSteps: 14 });
        const result = f.bridge.mapDomPosition(at(f.root, [0, 0, 0, 0]), 2, BRIDGE_AFFINITY.downstream);
        expect(codeOf(result)).toBe('oversizeProjection');
        if (!result.ok) {
            expect(result.reason).toBe('conversionBudgetExceeded');
            expect(result.steps).toBe(14);
        }
    });
});

interface Inventory {
    label: string;
    document: object;
    containers: number;
    runs: number;
    addressableNodes: number;
    pairIndexEntries: number;
    slotEntries: number;
    prefixEntries: number;
    entriesUsed: number;
}

// The complete retained inventory, worked out per fixture from the published formula: one record, one node association per
// addressable node, one child-slot entry per projected child and one cumulative-prefix entry per occurrence boundary per
// container, plus one run record and one pair-index entry per text run.
const INVENTORIES: Inventory[] = [
    {
        label: 'an empty paragraph: container element and caret affordance, no runs',
        document: EMPTY,
        containers: 1, runs: 0, addressableNodes: 2, pairIndexEntries: 0, slotEntries: 1, prefixEntries: 1,
        entriesUsed: 5,
    },
    {
        label: 'BMP-only text: one run, no pair entries',
        document: HELLO,
        containers: 1, runs: 1, addressableNodes: 3, pairIndexEntries: 0, slotEntries: 1, prefixEntries: 2,
        entriesUsed: 8,
    },
    {
        label: 'supplementary text: one run carrying one pair entry',
        document: SURROGATE,
        containers: 1, runs: 1, addressableNodes: 3, pairIndexEntries: 1, slotEntries: 1, prefixEntries: 2,
        entriesUsed: 9,
    },
    {
        label: 'supplementary text with a ZWJ sequence: two pair entries',
        document: ZWJ,
        containers: 1, runs: 1, addressableNodes: 3, pairIndexEntries: 2, slotEntries: 1, prefixEntries: 2,
        entriesUsed: 10,
    },
    {
        label: 'two adjacent text runs',
        document: ADJACENT,
        containers: 1, runs: 2, addressableNodes: 5, pairIndexEntries: 0, slotEntries: 2, prefixEntries: 3,
        entriesUsed: 13,
    },
    {
        label: 'a run, an atomic inline item and a run: the item takes a slot but no association',
        document: ATOMIC,
        containers: 1, runs: 2, addressableNodes: 5, pairIndexEntries: 0, slotEntries: 3, prefixEntries: 4,
        entriesUsed: 15,
    },
    {
        label: 'a run, a line break, a tab and a run: every occurrence takes a slot and a prefix entry',
        document: STRUCTURAL_INLINE,
        containers: 1, runs: 2, addressableNodes: 5, pairIndexEntries: 0, slotEntries: 4, prefixEntries: 5,
        entriesUsed: 17,
    },
    {
        label: 'six text runs',
        document: SIX_RUNS,
        containers: 1, runs: 6, addressableNodes: 13, pairIndexEntries: 0, slotEntries: 6, prefixEntries: 7,
        entriesUsed: 33,
    },
    {
        label: 'twelve non-text occurrences in one container',
        document: MANY12,
        containers: 1, runs: 0, addressableNodes: 1, pairIndexEntries: 0, slotEntries: 12, prefixEntries: 13,
        entriesUsed: 27,
    },
    {
        label: 'three containers, each individually valid',
        document: THREE,
        containers: 3, runs: 3, addressableNodes: 9, pairIndexEntries: 0, slotEntries: 3, prefixEntries: 6,
        entriesUsed: 24,
    },
    {
        label: 'a nested supported container',
        document: QUOTE,
        containers: 1, runs: 1, addressableNodes: 3, pairIndexEntries: 0, slotEntries: 1, prefixEntries: 2,
        entriesUsed: 8,
    },
];

describe('R1 F02: the complete retained index is bounded by one aggregate allowance', () => {
    test('the six-kind inventory closes on the aggregate entry count for every shape', () => {
        for (const row of INVENTORIES) {
            const f = project(row.document, { maxBridgeIndexEntries: row.entriesUsed });
            const summary = f.bridge.indexSummary();
            if (!summary.available) {
                throw new Error(row.label + ' was refused at its exact inventory: ' + summary.code + ' ' + summary.reason);
            }
            expect(summary.containers).toBe(row.containers);
            expect(summary.runs).toBe(row.runs);
            expect(summary.addressableNodes).toBe(row.addressableNodes);
            expect(summary.pairIndexEntries).toBe(row.pairIndexEntries);
            expect(summary.slotEntries).toBe(row.slotEntries);
            expect(summary.prefixEntries).toBe(row.prefixEntries);
            // The published formula, summed independently of the counter the implementation reports.
            expect(summary.entriesUsed).toBe(row.containers + row.addressableNodes + row.slotEntries + row.prefixEntries
                + row.runs + row.pairIndexEntries);
            expect(summary.entriesUsed).toBe(row.entriesUsed);
        }
    });

    test('one entry above the inventory is affordable and one entry below refuses the whole index', () => {
        for (const row of INVENTORIES) {
            const above = project(row.document, { maxBridgeIndexEntries: row.entriesUsed + 1 });
            expect(above.bridge.indexSummary().available).toBe(true);

            const below = project(row.document, { maxBridgeIndexEntries: row.entriesUsed - 1 });
            const summary = below.bridge.indexSummary();
            expect(summary.available).toBe(false);
            expect(summary.code).toBe('oversizeProjection');
            expect(summary.reason).toBe('aggregateIndexBudgetExceeded');
            expect(summary.countedEntries).toBe(row.entriesUsed);
            // The count that would have been needed is reported while nothing at all is retained, which is the refusal
            // before the oversized allocation: the slot and prefix tables are never built for a container that does not
            // fit.
            expect(summary.entriesUsed).toBe(0);
            expect(summary.slotEntries).toBe(0);
            expect(summary.prefixEntries).toBe(0);
            expect(codeOf(below.bridge.mapDomPosition(at(below.root, [0, 0]), 0, BRIDGE_AFFINITY.downstream)))
                .toBe('oversizeProjection');
        }
    });

    test('the aggregate covers several individually valid containers', () => {
        // Each 'Hello' paragraph needs 8 entries on its own, comfortably inside the default allowance. Three of them need
        // 24, so 23 refuses the whole projection and 24 accepts it.
        expect(project(THREE, { maxBridgeIndexEntries: 23 }).bridge.indexSummary().available).toBe(false);
        const accepted = project(THREE, { maxBridgeIndexEntries: 24 });
        expect(accepted.bridge.indexSummary().available).toBe(true);
        expect(accepted.bridge.indexSummary().containers).toBe(3);
        expect(accepted.bridge.indexSummary().entriesUsed).toBe(24);
    });

    test('a node association is charged even though the renderer already charged that DOM node', () => {
        // The renderer's node allowance covers DOM node creation; the bridge's aggregate covers the retained association
        // records. Meeting the node allowance exactly (HELLO projects five DOM nodes) does not put the associations on a
        // free pass.
        const f = project(HELLO, { maxProjectedNodes: 5 });
        const summary = f.bridge.indexSummary();
        expect(summary.available).toBe(true);
        expect(summary.addressableNodes).toBe(3);
        expect(summary.entriesUsed).toBe(8);

        // The two budgets are enforced independently: the same document at a node allowance of 4 never projects at all,
        // which is a renderer refusal rather than a bridge one.
        const made = snapshotOf(HELLO);
        const renderer = new FlowRenderer(allowancesOf({ maxProjectedNodes: 4 }).allowances);
        const outcome = renderer.render(made.snapshot);
        expect(outcome.ok).toBe(false);
        expect(outcome.faults[0].code).toBe('oversizeProjection');
    });

    test('an index refusal leaves the read-only document viewable', () => {
        const f = project(THREE, { maxBridgeIndexEntries: 23 });
        expect(f.bridge.indexSummary().available).toBe(false);
        expect(at(f.root, [0, 0]).textContent).toBe('Hello');
        expect(at(f.root, [0, 1]).textContent).toBe('Hello');
        expect(at(f.root, [0, 2]).textContent).toBe('Hello');
        expect(f.renderer.elementOf(blockAddress(f.identity, 1)) === null).toBe(false);
        expect(codeOf(f.bridge.mapLogicalPosition(f.snapshot, blockAddress(f.identity, 1), 2,
            BRIDGE_AFFINITY.downstream))).toBe('oversizeProjection');
    });

    test('there is one aggregate index allowance, not a second one for the retained tables', () => {
        // Temporary construction collections are bounded by the projection's own node allowance, which is proven in
        // bridge.ts's header; no second configurable index allowance was introduced.
        const indexKeys = PRESENTATION_ALLOWANCE_KEYS.filter((key) => /Bridge|Index/i.test(key));
        expect(indexKeys).toEqual(['maxBridgeIndexEntries']);
    });
});

describe('R1 F03: projection divergence is detected and refused in both directions', () => {
    /**
     * The canonical text of a fixture, read before and after a DOM tampering. A refusal that leaves this changed would
     * mean the projection was used as a source of document content (directive section 4).
     */
    function canonical(f: Fixture): string {
        return f.snapshot.canonicalText().text;
    }

    test('1. an owned text node moved into another owned wrapper is refused', () => {
        const f = project(ADJACENT);
        const before = canonical(f);
        const firstWrapper = at(f.root, [0, 0, 0]) as HTMLElement;
        const secondWrapper = at(f.root, [0, 0, 1]) as HTMLElement;
        const firstText = at(f.root, [0, 0, 0, 0]) as Text;
        secondWrapper.appendChild(firstText);

        // The node is still owned by this projection, so provenance alone would have accepted it at the wrong coordinate.
        const forward = f.bridge.mapDomPosition(firstText, 0, BRIDGE_AFFINITY.downstream);
        if (forward.ok) {
            throw new Error('a moved text node was converted at logical offset ' + forward.logicalOffset);
        }
        expect(forward.code).toBe('projectionStale');
        expect(forward.reason).toBe('the projected run no longer sits where the index recorded it: run-text-parent-diverged');

        const back = f.bridge.mapLogicalPosition(f.snapshot, blockAddress(f.identity, 0), 0, BRIDGE_AFFINITY.downstream);
        if (back.ok) {
            throw new Error('the same damage produced a caret in the other direction');
        }
        expect(back.code).toBe('projectionStale');
        expect(back.reason).toBe('the projected run no longer sits where the index recorded it: run-text-parent-diverged');

        // Nothing was repaired, and nothing canonical moved.
        expect(firstWrapper.childNodes.length).toBe(0);
        expect(secondWrapper.childNodes.length).toBe(2);
        expect(canonical(f)).toBe(before);
    });

    test('2. an owned run wrapper moved into another container is refused', () => {
        const f = project(THREE);
        const before = canonical(f);
        const secondParagraph = at(f.root, [0, 1]) as HTMLElement;
        const firstWrapper = at(f.root, [0, 0, 0]) as HTMLElement;
        secondParagraph.appendChild(firstWrapper);
        const movedText = at(f.root, [0, 1, 1, 0]) as Text;

        const forward = f.bridge.mapDomPosition(movedText, 0, BRIDGE_AFFINITY.downstream);
        if (forward.ok) {
            throw new Error('a wrapper moved between containers was converted at offset ' + forward.logicalOffset);
        }
        expect(forward.code).toBe('projectionStale');
        expect(forward.reason).toBe('the projected run no longer sits where the index recorded it: run-parent-diverged');

        const back = f.bridge.mapLogicalPosition(f.snapshot, blockAddress(f.identity, 0), 2, BRIDGE_AFFINITY.downstream);
        if (back.ok) {
            throw new Error('the original container still resolved a caret for a run that left it');
        }
        expect(back.code).toBe('projectionStale');
        // In this direction the container-level gate is consulted before the run record, so the divergence is reported as
        // the child list no longer matching the retained child-slot table.
        expect(back.reason).toBe('the projected container no longer matches its child-slot table');
        expect(canonical(f)).toBe(before);
    });

    test('3. owned siblings reordered without changing the child count are refused', () => {
        const f = project(ADJACENT);
        const before = canonical(f);
        const container = at(f.root, [0, 0]) as HTMLElement;
        container.insertBefore(at(f.root, [0, 0, 1]), at(f.root, [0, 0, 0]));
        expect(container.childNodes.length).toBe(2);

        // The run check: the child actually at the recorded slot is no longer this run's wrapper.
        const runDirection = f.bridge.mapDomPosition(at(f.root, [0, 0, 1, 0]), 0, BRIDGE_AFFINITY.downstream);
        if (runDirection.ok) {
            throw new Error('a reordered run was converted at offset ' + runDirection.logicalOffset);
        }
        expect(runDirection.code).toBe('projectionStale');
        expect(runDirection.reason).toBe('the projected run no longer sits where the index recorded it: run-child-order-diverged');

        // The slot check: the stamped child at that boundary names a different occurrence.
        const slotDirection = f.bridge.mapDomPosition(container, 0, BRIDGE_AFFINITY.downstream);
        if (slotDirection.ok) {
            throw new Error('a reordered child produced the boundary offset ' + slotDirection.logicalOffset);
        }
        expect(slotDirection.code).toBe('projectionStale');
        expect(slotDirection.reason).toBe('the projected child at that boundary no longer matches the indexed occurrence'
            + ': container-slot-order-diverged');
        expect(canonical(f)).toBe(before);
    });

    test('4. a foreign child substituted for an owned one is refused with the child count unchanged', () => {
        const f = project(HELLO);
        const before = canonical(f);
        const container = at(f.root, [0, 0]) as HTMLElement;
        container.replaceChild(document.createElement('span'), at(f.root, [0, 0, 0]));
        expect(container.childNodes.length).toBe(1);

        const boundary = f.bridge.mapDomPosition(container, 0, BRIDGE_AFFINITY.downstream);
        if (boundary.ok) {
            throw new Error('a foreign child produced the boundary offset ' + boundary.logicalOffset);
        }
        expect(boundary.code).toBe('projectionStale');
        expect(boundary.reason).toBe('the projected child at that boundary no longer matches the indexed occurrence'
            + ': container-child-foreign');

        const back = f.bridge.mapLogicalPosition(f.snapshot, blockAddress(f.identity, 0), 5, BRIDGE_AFFINITY.downstream);
        if (back.ok) {
            throw new Error('the container end was resolved through a child the index does not record');
        }
        expect(back.code).toBe('projectionStale');
        expect(back.reason).toContain('container-child-foreign');
        expect(canonical(f)).toBe(before);
    });

    test('5. a shortened owned text node is refused before its offset map is used', () => {
        const f = project(HELLO);
        const before = canonical(f);
        const text = at(f.root, [0, 0, 0, 0]) as Text;
        text.data = 'Hell';

        const forward = f.bridge.mapDomPosition(text, 2, BRIDGE_AFFINITY.downstream);
        if (forward.ok) {
            throw new Error('a shortened text node was converted at offset ' + forward.logicalOffset);
        }
        expect(forward.code).toBe('projectionStale');
        expect(forward.reason).toBe('the projected text no longer matches the canonical text the index recorded: run-text-length-diverged');

        const back = f.bridge.mapLogicalPosition(f.snapshot, blockAddress(f.identity, 0), 2, BRIDGE_AFFINITY.downstream);
        if (back.ok) {
            throw new Error('the same damage produced a caret in the other direction');
        }
        expect(back.code).toBe('projectionStale');
        expect(back.reason).toBe('the projected text no longer matches the canonical text the index recorded: run-text-length-diverged');
        expect(text.data).toBe('Hell');
        expect(canonical(f)).toBe(before);
    });

    test('6. text replaced by different text of the same UTF-16 length is refused', () => {
        const f = project(HELLO);
        const before = canonical(f);
        const text = at(f.root, [0, 0, 0, 0]) as Text;
        text.data = 'World';

        const forward = f.bridge.mapDomPosition(text, 2, BRIDGE_AFFINITY.downstream);
        if (forward.ok) {
            throw new Error('a same-length substitution was converted at offset ' + forward.logicalOffset);
        }
        expect(forward.code).toBe('projectionStale');
        expect(forward.reason).toBe('the projected text no longer matches the canonical text the index recorded: run-text-content-diverged');

        const back = f.bridge.mapLogicalPosition(f.snapshot, blockAddress(f.identity, 0), 4, BRIDGE_AFFINITY.downstream);
        if (back.ok) {
            throw new Error('a same-length substitution produced a caret in the other direction');
        }
        expect(back.code).toBe('projectionStale');
        expect(back.reason).toBe('the projected text no longer matches the canonical text the index recorded: run-text-content-diverged');
        expect(text.data).toBe('World');
        expect(canonical(f)).toBe(before);
    });

    test('7. surrogate pairs redistributed inside the same UTF-16 length are refused', () => {
        const f = project(SURROGATE);   // 'A' + U+1F60D + 'B': the pair sits at run-relative UTF-16 offsets 1 and 2
        const before = canonical(f);
        const text = at(f.root, [0, 0, 0, 0]) as Text;
        text.data = '\ud83d\ude0dAB';  // four units again, but the pair now sits at offsets 0 and 1

        // UTF-16 offset 3 is a legal boundary in the tampered text too, so the stored map would have answered with a
        // plausible caret at code point 2. The length comparison cannot see this; the exact code-unit comparison does.
        expect(text.data.length).toBe(4);
        const forward = f.bridge.mapDomPosition(text, 3, BRIDGE_AFFINITY.downstream);
        if (forward.ok) {
            throw new Error('a redistributed pair was converted at offset ' + forward.logicalOffset);
        }
        expect(forward.code).toBe('projectionStale');
        expect(forward.reason).toBe('the projected text no longer matches the canonical text the index recorded: run-text-content-diverged');

        const back = f.bridge.mapLogicalPosition(f.snapshot, blockAddress(f.identity, 0), 2, BRIDGE_AFFINITY.downstream);
        if (back.ok) {
            throw new Error('the same damage produced a caret in the other direction');
        }
        expect(back.code).toBe('projectionStale');
        expect(back.reason).toBe('the projected text no longer matches the canonical text the index recorded: run-text-content-diverged');
        expect(canonical(f)).toBe(before);
    });

    test('8. a child inserted into the empty caret affordance is refused in both directions', () => {
        const f = project(EMPTY);
        const before = canonical(f);
        const affordance = at(f.root, [0, 0, 0]) as HTMLElement;
        affordance.appendChild(document.createTextNode('x'));

        const forward = f.bridge.mapDomPosition(affordance, 0, BRIDGE_AFFINITY.downstream);
        if (forward.ok) {
            throw new Error('a damaged affordance was converted at offset ' + forward.logicalOffset);
        }
        expect(forward.code).toBe('projectionStale');
        expect(forward.reason).toBe('the caret affordance no longer sits where the index recorded it: caret-affordance-children-diverged');

        const back = f.bridge.mapLogicalPosition(f.snapshot, blockAddress(f.identity, 0), 0, BRIDGE_AFFINITY.downstream);
        if (back.ok) {
            throw new Error('the affordance refusal is not limited to one direction');
        }
        expect(back.code).toBe('projectionStale');
        expect(back.reason).toBe('the caret affordance no longer sits where the index recorded it: caret-affordance-children-diverged');
        expect(affordance.textContent).toBe('x');
        expect(canonical(f)).toBe(before);
    });

    test('9. a detached projected node, and a detached projected root, are both refused', () => {
        const f = project(HELLO);
        const before = canonical(f);
        const wrapper = at(f.root, [0, 0, 0]) as HTMLElement;
        const text = at(f.root, [0, 0, 0, 0]) as Text;
        wrapper.remove();

        // A node that no longer descends from the projected root is outside the projection, exactly as the ownership
        // vocabulary has always reported it.
        const detachedNode = f.bridge.mapDomPosition(text, 0, BRIDGE_AFFINITY.downstream);
        if (detachedNode.ok) {
            throw new Error('a detached node was converted at offset ' + detachedNode.logicalOffset);
        }
        expect(detachedNode.code).toBe('outsideProjection');

        // The container's own child list now disagrees with the retained child-slot table, so a boundary coordinate is
        // refused as projection divergence rather than being resolved against the table.
        const detachedBoundary = f.bridge.mapLogicalPosition(f.snapshot, blockAddress(f.identity, 0), 5,
            BRIDGE_AFFINITY.downstream);
        if (detachedBoundary.ok) {
            throw new Error('a boundary was resolved through a child list that no longer matches the slot table');
        }
        expect(detachedBoundary.code).toBe('projectionStale');
        expect(detachedBoundary.reason).toBe('the projected container no longer matches its child-slot table');

        // Detaching the root makes every node beneath it not live, in either direction.
        f.root.remove();
        const reprojected = project(HELLO);
        reprojected.root.remove();
        const detachedRoot = reprojected.bridge.mapDomPosition(at(reprojected.root, [0, 0, 0, 0]), 2,
            BRIDGE_AFFINITY.downstream);
        if (detachedRoot.ok) {
            throw new Error('a coordinate came back through a detached root');
        }
        expect(detachedRoot.code).toBe('projectionStale');
        expect(detachedRoot.reason).toBe('the projected root is no longer attached to the document');
        const detachedRootBack = reprojected.bridge.mapLogicalPosition(reprojected.snapshot, blockAddress(reprojected.identity, 0),
            2, BRIDGE_AFFINITY.downstream);
        if (detachedRootBack.ok) {
            throw new Error('the detached root gate is not limited to one direction');
        }
        expect(detachedRootBack.code).toBe('projectionStale');
        expect(detachedRootBack.reason).toBe('the projected root is no longer attached to the document');
        expect(canonical(f)).toBe(before);
    });

    test('10. a non-text child adjacent to a requested boundary is refused', () => {
        const f = project(MANY12);
        const before = canonical(f);
        const container = at(f.root, [0, 0]) as HTMLElement;
        container.replaceChild(document.createElement('div'), container.childNodes[5]);
        expect(container.childNodes.length).toBe(12);

        const boundary = f.bridge.mapDomPosition(container, 5, BRIDGE_AFFINITY.downstream);
        if (boundary.ok) {
            throw new Error('a boundary beside a substituted non-text child produced offset ' + boundary.logicalOffset);
        }
        expect(boundary.code).toBe('projectionStale');
        expect(boundary.reason).toBe('the projected child at that boundary no longer matches the indexed occurrence'
            + ': container-child-foreign');

        const back = f.bridge.mapLogicalPosition(f.snapshot, blockAddress(f.identity, 0), 5, BRIDGE_AFFINITY.downstream);
        if (back.ok) {
            throw new Error('the same damage produced a DOM boundary in the other direction');
        }
        expect(back.code).toBe('projectionStale');
        expect(back.reason).toContain('container-child-foreign');
        expect(canonical(f)).toBe(before);
    });

    test('divergence is reported, never repaired, and never reconstructed from the DOM', () => {
        const f = project(HELLO);
        const before = canonical(f);
        const text = at(f.root, [0, 0, 0, 0]) as Text;
        text.data = 'XXXXX';
        for (let attempt = 0; attempt < 3; attempt += 1) {
            const result = f.bridge.mapDomPosition(text, 2, BRIDGE_AFFINITY.downstream);
            if (result.ok) {
                throw new Error('divergence was accepted on attempt ' + attempt);
            }
            expect(result.code).toBe('projectionStale');
            // The bridge wrote nothing back: the tampering is still exactly as it was left, and the canonical snapshot
            // has not moved towards it.
            expect(text.data).toBe('XXXXX');
            expect(canonical(f)).toBe(before);
        }
        expect(f.snapshot.canonicalText().text.indexOf('XXXXX')).toBe(-1);
    });
});

describe('R1 F04: refusal bounds carry their own scale and origin', () => {
    test('a surrogate pair has two addressable boundaries and one invalid interior', () => {
        const f = project(SURROGATE);   // 'A' + U+1F60D + 'B': the pair occupies UTF-16 offsets 1 and 2
        const text = at(f.root, [0, 0, 0, 0]) as Text;
        const container = blockAddress(f.identity, 0);

        coordinate(f.bridge.mapDomPosition(text, 1, BRIDGE_AFFINITY.downstream), text, 1, container, 1);
        coordinate(f.bridge.mapDomPosition(text, 3, BRIDGE_AFFINITY.downstream), text, 3, container, 2);

        // The interior offset 2 must report the pair's own ends: lower = pair start (1), upper = pair start + 2 (3).
        // The P.2b figure of pair start + 1 pointed back at the interior offset itself, which is not addressable.
        const interior = f.bridge.mapDomPosition(text, 2, BRIDGE_AFFINITY.downstream);
        if (interior.ok) {
            throw new Error('the interior of a surrogate pair produced a coordinate');
        }
        expect(interior.code).toBe('invalidPosition');
        expect(interior.lowerBound).toBe(1);
        expect(interior.upperBound).toBe(3);
        expect(interior.boundScale).toBe('utf16-run-relative');
    });

    test('both bound scales appear in one fixture, and the discriminator distinguishes them', () => {
        const f = project(ZWJ);   // U+1F60D ZWJ U+1F60D: five UTF-16 units, three code points, one grapheme cluster
        const text = at(f.root, [0, 0, 0, 0]) as Text;

        // UTF-16 offset 1 is inside the first pair. The bounds are run-relative UTF-16 offsets around that pair.
        const pairInterior = f.bridge.mapDomPosition(text, 1, BRIDGE_AFFINITY.downstream);
        if (pairInterior.ok) {
            throw new Error('a surrogate interior produced a coordinate');
        }
        expect(pairInterior.code).toBe('invalidPosition');
        expect(pairInterior.lowerBound).toBe(0);
        expect(pairInterior.upperBound).toBe(2);
        expect(pairInterior.boundScale).toBe('utf16-run-relative');

        // UTF-16 offsets 2 and 3 are legal UTF-16 boundaries but sit inside a single grapheme cluster. The bounds the
        // engine publishes are container-relative code points, and are deliberately not relabelled into the caller's
        // UTF-16 scale.
        const graphemeInterior = f.bridge.mapDomPosition(text, 2, BRIDGE_AFFINITY.downstream);
        if (graphemeInterior.ok) {
            throw new Error('a grapheme interior produced a coordinate');
        }
        expect(graphemeInterior.code).toBe('positionUnmappable');
        expect(graphemeInterior.lowerBound).toBe(0);
        expect(graphemeInterior.upperBound).toBe(3);
        expect(graphemeInterior.boundScale).toBe('codepoint-container-relative');

        // The second pair's ends, again in the caller's own scale.
        const secondPairInterior = f.bridge.mapDomPosition(text, 4, BRIDGE_AFFINITY.downstream);
        if (secondPairInterior.ok) {
            throw new Error('a surrogate interior produced a coordinate');
        }
        expect(secondPairInterior.lowerBound).toBe(3);
        expect(secondPairInterior.upperBound).toBe(5);
        expect(secondPairInterior.boundScale).toBe('utf16-run-relative');

        // A caller that reads the discriminator cannot confuse the two kinds of bound.
        expect(pairInterior.boundScale).not.toBe(graphemeInterior.boundScale);
    });

    test('a grapheme-interior refusal keeps the engine\'s own code-point bounds', () => {
        const f = project(COMBINING);   // 'e' + U+0300 + 'x': three code points, two grapheme clusters
        const result = f.bridge.mapLogicalPosition(f.snapshot, blockAddress(f.identity, 0), 1,
            BRIDGE_AFFINITY.downstream);
        if (result.ok) {
            throw new Error('offset 1 is inside the \'e\' + U+0300 cluster');
        }
        expect(result.code).toBe('positionUnmappable');
        expect(result.lowerBound).toBe(0);
        expect(result.upperBound).toBe(2);
        expect(result.boundScale).toBe('codepoint-container-relative');
    });

    test('an out-of-range text offset reports the run\'s own UTF-16 extent', () => {
        const f = project(HELLO);
        const text = at(f.root, [0, 0, 0, 0]) as Text;
        const result = f.bridge.mapDomPosition(text, 9, BRIDGE_AFFINITY.downstream);
        if (result.ok) {
            throw new Error('offset 9 is outside \'Hello\'');
        }
        expect(result.code).toBe('invalidPosition');
        expect(result.limit).toBe(5);
        expect(result.lowerBound).toBe(0);
        expect(result.upperBound).toBe(5);
        expect(result.boundScale).toBe('utf16-run-relative');
    });
});

describe('R1 F05: a construction refusal keeps its own type', () => {
    /** A bridge that has never been given an index, so no coordinate infrastructure exists yet. */
    function freshBridge(): CoordinateBridge {
        const allowances = allowancesOf(null).allowances;
        return new CoordinateBridge(ENGINE, new FlowRenderer(allowances), allowances);
    }

    test('before any index exists the refusal says so', () => {
        const bridge = freshBridge();
        const forward = bridge.mapDomPosition(document.createElement('div'), 0, BRIDGE_AFFINITY.downstream);
        if (forward.ok) {
            throw new Error('a bridge with no index produced a coordinate');
        }
        expect(forward.code).toBe('positionUnmappable');
        expect(forward.reason).toBe('coordinate-index-not-established');

        const back = bridge.mapLogicalPosition(null, null, 0, BRIDGE_AFFINITY.downstream);
        if (back.ok) {
            throw new Error('a bridge with no index produced a coordinate');
        }
        expect(back.code).toBe('positionUnmappable');
        expect(back.reason).toBe('coordinate-index-not-established');

        // The summary distinguishes "nothing has been attempted" from "an attempt was refused".
        const summary = bridge.indexSummary();
        expect(summary.available).toBe(false);
        expect(summary.code).toBe(null);
        expect(summary.reason).toBe('');
        expect(summary.countedEntries).toBe(0);
    });

    test('resource exhaustion is reported as exhaustion, with the count that would have been needed', () => {
        const f = project(THREE, { maxBridgeIndexEntries: 23 });
        const summary = f.bridge.indexSummary();
        expect(summary.available).toBe(false);
        expect(summary.code).toBe('oversizeProjection');
        expect(summary.reason).toBe('aggregateIndexBudgetExceeded');
        expect(summary.countedEntries).toBe(24);

        const result = f.bridge.mapDomPosition(at(f.root, [0, 0]), 0, BRIDGE_AFFINITY.downstream);
        if (result.ok) {
            throw new Error('a conversion succeeded against a refused index');
        }
        expect(result.code).toBe('oversizeProjection');
        expect(result.reason).toBe('coordinate-index-unavailable:aggregateIndexBudgetExceeded');
    });

    test('an index that could not be built over a damaged projection stays a projection refusal', () => {
        const f = project(HELLO);
        const outcome = f.renderer.render(f.snapshot);
        if (!outcome.ok) {
            throw new Error('the projection must succeed before it is damaged');
        }
        const root = outcome.root as HTMLElement;
        document.body.appendChild(root);
        attached.push(root);
        // Damage the projection between rendering and indexing: the run wrapper is replaced by a node this renderer never
        // stamped, so the index cannot be built at all.
        const paragraphElement = root.childNodes[0].childNodes[0] as HTMLElement;
        paragraphElement.replaceChild(document.createElement('b'), paragraphElement.childNodes[0]);

        const bridge = new CoordinateBridge(ENGINE, f.renderer, f.allowances);
        bridge.attach(f.snapshot, outcome);
        const summary = bridge.indexSummary();
        expect(summary.available).toBe(false);
        expect(summary.code).toBe('projectionStale');
        expect(summary.reason).toBe('unstamped-child-in-container');

        const result = bridge.mapDomPosition(paragraphElement.childNodes[0] as Node, 0, BRIDGE_AFFINITY.downstream);
        if (result.ok) {
            throw new Error('a coordinate came back through an index that was never built');
        }
        expect(result.code).toBe('projectionStale');
        expect(result.reason).toBe('coordinate-index-unavailable:unstamped-child-in-container');
        // The P.2b behaviour this replaces: every construction failure was reported as an oversize projection.
        expect(result.code).not.toBe('oversizeProjection');
    });

    test('a construction failure reported by the renderer keeps the renderer\'s own code', () => {
        const f = project(HELLO);
        const outcome = f.renderer.render(f.snapshot);
        if (!outcome.ok) {
            throw new Error('the projection must succeed first');
        }
        const bridge = new CoordinateBridge(ENGINE, f.renderer, f.allowances);
        bridge.attach(f.snapshot, {
            ...outcome,
            ok: false,
            root: null,
            faults: [{ code: 'staleGeneration', detail: 'a construction failure reported by the renderer' }],
        });

        const summary = bridge.indexSummary();
        expect(summary.available).toBe(false);
        expect(summary.code).toBe('staleGeneration');

        const result = bridge.mapDomPosition(document.createElement('div'), 0, BRIDGE_AFFINITY.downstream);
        if (result.ok) {
            throw new Error('a conversion came back for a projection that never rendered');
        }
        expect(result.code).toBe('staleGeneration');
        expect(result.reason).toBe('coordinate-index-unavailable:projection-unavailable');
    });

    test('exhaustion, missing infrastructure, a foreign node and an unsupported mapping are four different refusals', () => {
        const exhaustedFixture = project(THREE, { maxBridgeIndexEntries: 23 });
        const exhausted = exhaustedFixture.bridge.mapDomPosition(at(exhaustedFixture.root, [0, 0]), 0,
            BRIDGE_AFFINITY.downstream);
        const never = freshBridge().mapDomPosition(document.createElement('div'), 0, BRIDGE_AFFINITY.downstream);
        const damaged = project(HELLO);
        const unsupported = project(PLACEHOLDER);

        const unsupportedResult = unsupported.bridge.mapDomPosition(at(unsupported.root, [0, 0, 1]), 0,
            BRIDGE_AFFINITY.downstream);
        if (unsupportedResult.ok) {
            throw new Error('a placeholder interior should not be addressable');
        }

        const codes = [codeOf(exhausted), codeOf(never), codeOf(damaged.bridge.mapDomPosition(
            document.createElement('div'), 0, BRIDGE_AFFINITY.downstream)), codeOf(unsupportedResult)];
        expect(codes).toEqual(['oversizeProjection', 'positionUnmappable', 'outsideProjection', 'positionUnmappable']);
        // The two positionUnmappable refusals are still distinguishable by reason: one names missing infrastructure, the
        // other names the node kind that carries no coordinate.
        expect(reasonOf(never)).toBe('coordinate-index-not-established');
        expect(reasonOf(unsupportedResult)).not.toBe('coordinate-index-not-established');
    });
});

/**
 * The scheme R1 retired, re-created here only so the CP0-A regression can name what the deterministic comparison replaces.
 * Both digests are polynomial hashes over a 32-bit ring, so any change (δ0, δ1, δ2, δ3) across four consecutive UTF-16
 * units satisfying
 *
 *     31²·δ1 + 31·δ2 + δ3 = 0    and    131²·δ1 + 131·δ2 + δ3 = 0
 *
 * leaves both of them untouched: δ = (0, k, −162k, 4061k) for any integer k. Two instances are used below — one that
 * preserves the code-point count, one that does not.
 */
function retiredDigestsOf(text: string): [number, number] {
    let a = 0x9e3779b9;
    let b = 0x85ebca6b;
    for (let index = 0; index < text.length; index += 1) {
        a = (Math.imul(a, 31) + text.charCodeAt(index)) | 0;
        b = (Math.imul(b, 131) + text.charCodeAt(index)) | 0;
    }
    return [a >>> 0, b >>> 0];
}

/**
 * Two colliding pairs. The first keeps four code points either side; the second maps four UTF-16 units onto four code
 * points on one side and three on the other, so it also changes the code-point-to-unit mapping the coordinate index
 * depends on.
 */
const COLLIDING_PAIRS: [string, string][] = [
    ['Aa\u0320a', 'Ab\u027E\u103E'],
    ['Aa\uE077\u0FD4', 'An\uD83D\uDE0D'],
];

describe('WE-M1.4-P.2c-CP0-A deterministic text integrity', () => {
    test('the retired rolling-digest scheme collides on constructed pairs', () => {
        for (const [left, right] of COLLIDING_PAIRS) {
            expect(left).not.toBe(right);
            expect(left.length).toBe(right.length);
            expect(retiredDigestsOf(left)).toEqual(retiredDigestsOf(right));
        }
        // The coordinate-mapping case: equal UTF-16 length, different code-point count.
        expect([...'Aa\uE077\u0FD4'].length).toBe(4);
        expect([...'An\uD83D\uDE0D'].length).toBe(3);
    });

    test('the bridge detects each colliding pair where the digest could not, in both directions', () => {
        for (const [first, second] of COLLIDING_PAIRS) {
            for (const [authored, projected] of [[first, second], [second, first]]) {
                const f = project(flowDocument([paragraph('cp0p', [{ text: authored }])]));
                const before = f.snapshot.canonicalText().text;
                const node = at(f.root, [0, 0, 0, 0]) as Text;
                expect(node.data).toBe(authored);
                node.data = projected;

                // Both pairs have the same UTF-16 length, so the length gate passes and only the exact comparison can
                // catch them. The reason names the comparison, not the gate.
                const forward = f.bridge.mapDomPosition(node, 1, BRIDGE_AFFINITY.downstream);
                expect(codeOf(forward), `${authored} against ${projected}`).toBe('projectionStale');
                expect(reasonOf(forward))
                    .toBe('the projected text no longer matches the canonical text the index recorded:'
                        + ' run-text-content-diverged');

                const back = f.bridge.mapLogicalPosition(f.snapshot, blockAddress(f.identity, 0), 1,
                    BRIDGE_AFFINITY.downstream);
                expect(codeOf(back), `${authored} against ${projected}`).toBe('projectionStale');
                expect(reasonOf(back))
                    .toBe('the projected text no longer matches the canonical text the index recorded:'
                        + ' run-text-content-diverged');

                // Nothing was repaired, and nothing the tampering produced was imported into the canonical snapshot.
                expect(node.data).toBe(projected);
                expect(f.snapshot.canonicalText().text).toBe(before);
            }
        }
    });

    test('comparison work is reserved in full before it runs, and the refusal separates performed from attempted', () => {
        // Inherited assertion updated for R1-01. The whole-projection comparison now happens while the candidate is
        // prepared, so an unchanged projection never pays it per conversion and the allowance that sufficed for it before
        // is no longer the interesting case. The reservation is exercised where it still applies: on a generation whose
        // proof a mutation invalidated, whose run must be re-proved deterministically (CP0-A).
        const f = project(HELLO, { maxConversionSteps: 20 });
        const node = at(f.root, [0, 0, 0, 0]) as Text;
        // Same UTF-16 length, different text: the length gate passes, so only the reserved comparison can catch it.
        node.data = 'Hellx';
        const conversion = f.bridge.mapDomPosition(node, 2, BRIDGE_AFFINITY.downstream);
        expect(codeOf(conversion)).toBe('oversizeProjection');
        expect(reasonOf(conversion)).toBe('conversionBudgetExceeded');
        if (conversion.ok) {
            throw new Error('the comparison should not be afforded one step short');
        }
        // 18 steps were performed on the way to the comparison (17 for the walk plus one for the drained record). The comparison then asked
        // for one step per UTF-16 unit of "Hello" - five more - and charged none of them, so the text was never scanned
        // part way past the allowance. `steps` is the work actually performed; `counted` is the work attempted.
        expect(conversion.steps).toBe(18);
        expect(conversion.limit).toBe(20);
        expect(conversion.counted).toBe(23);
        // Inherited assertion, unchanged (CP0-A): the authoritative canonical text is read through the published query
        // surface before the per-unit comparison is reserved, so that read is already counted when the comparison is refused.
        expect(conversion.delegatedCalls).toBe(1);
        expect(f.snapshot.canonicalText().text).toBe(beforeCanonical(f));

        // One step more is affordable, which proves the refusal above was the comparison's own reservation rather than a
        // wider gate closing first.
        const exact = project(HELLO, { maxConversionSteps: 23 });
        const exactNode = at(exact.root, [0, 0, 0, 0]) as Text;
        exactNode.data = 'Hellx';
        const proved = exact.bridge.mapDomPosition(exactNode, 2, BRIDGE_AFFINITY.downstream);
        expect(codeOf(proved)).toBe('projectionStale');
        expect(reasonOf(proved))
            .toBe('the projected text no longer matches the canonical text the index recorded:'
                + ' run-text-content-diverged');
    });
});

describe('WE-M1.4-P.2c-CP0-B structural integrity', () => {
    /** The refusal a drained mutation record produces, in the bridge's existing vocabulary. */
    const STALE = 'the projection changed after this generation was published: projection-mutation-detected';

    function expectStale(result: BridgeConversion, label: string): void {
        expect(codeOf(result), label).toBe('projectionStale');
        expect(reasonOf(result), label).toBe(STALE);
    }

    test('an owned flow container moved to a different structural parent inside the root is refused', () => {
        const f = project(THREE);
        const before = beforeCanonical(f);
        const first = at(f.root, [0, 0]) as HTMLElement;
        // The container keeps its own subtree and stays inside the projection root; only its parent changes. Provenance
        // alone would still call it the first paragraph, which is exactly what CP0-B refuses to rely on, and no narrower
        // check of the run-to-container path can see it.
        f.root.appendChild(first);

        let callbacksDelivered = 0;
        const witness = new MutationObserver(() => {
            callbacksDelivered += 1;
        });
        witness.observe(f.root, { childList: true, subtree: true, characterData: true });

        expectStale(f.bridge.mapLogicalPosition(f.snapshot, blockAddress(f.identity, 1), 0,
            BRIDGE_AFFINITY.downstream), 'container relocated to the root');
        // The refusal was produced in the same synchronous turn as the mutation: no observer callback had been delivered
        // when the coordinate was refused, so discovery does not depend on asynchronous callback delivery.
        expect(callbacksDelivered).toBe(0);
        witness.disconnect();

        expect(f.snapshot.canonicalText().text).toBe(before);
        expect(at(f.root, [0]).childNodes.length).toBe(2);
    });

    test('the verdict is generation-scoped and sticky, not a record count that can run out', () => {
        const f = project(THREE);
        f.root.appendChild(at(f.root, [0, 0]) as HTMLElement);
        // The first conversion drains the pending records. A second conversion, with nothing further mutated, is refused
        // just the same: the generation is invalidated, not merely the record buffer.
        expectStale(f.bridge.mapLogicalPosition(f.snapshot, blockAddress(f.identity, 1), 0,
            BRIDGE_AFFINITY.downstream), 'first conversion after the relocation');
        expectStale(f.bridge.mapLogicalPosition(f.snapshot, blockAddress(f.identity, 2), 0,
            BRIDGE_AFFINITY.downstream), 'second conversion, no further mutation');
    });

    test('reordering sibling containers is refused', () => {
        const f = project(THREE);
        const section = at(f.root, [0]) as HTMLElement;
        const first = at(f.root, [0, 0]) as HTMLElement;
        const third = at(f.root, [0, 2]) as HTMLElement;
        section.insertBefore(third, first);
        expectStale(f.bridge.mapLogicalPosition(f.snapshot, blockAddress(f.identity, 0), 0,
            BRIDGE_AFFINITY.downstream), 'sibling containers reordered');
    });

    test('relocating a nested container out of its supported parent is refused', () => {
        const f = project(QUOTE);
        const section = at(f.root, [0]) as HTMLElement;
        const inner = at(f.root, [0, 0, 0]) as HTMLElement;
        section.appendChild(inner);
        // This case was already covered before CP0-B: the blockquote's recorded child slot no longer holds the paragraph,
        // so the occurrence cannot be resolved at all. It is refused rather than reconciled, and the drain is not what
        // catches it - the narrower child-slot check fires first, which is why the refusal keeps its own name.
        const result = f.bridge.mapLogicalPosition(f.snapshot, blockAddress(f.identity, 0), 0,
            BRIDGE_AFFINITY.downstream);
        expect(codeOf(result)).toBe('outsideProjection');
        expect(reasonOf(result)).toBe('the container is not a text-bearing projection target');
    });

    test('a boundary change inside a container is refused', () => {
        const f = project(ADJACENT);
        const paragraph = at(f.root, [0, 0]) as HTMLElement;
        const first = at(f.root, [0, 0, 0]);
        const second = at(f.root, [0, 0, 1]);
        paragraph.insertBefore(second, first);
        // Child order inside a container was already covered: the run-to-container checks compare the recorded child slot
        // against the live one, so the refusal keeps the narrower name rather than the drain's.
        const forward = f.bridge.mapDomPosition(second, 0, BRIDGE_AFFINITY.downstream);
        expect(codeOf(forward)).toBe('projectionStale');
        expect(reasonOf(forward))
            .toBe('the projected run no longer sits where the index recorded it: run-child-order-diverged');
        const back = f.bridge.mapLogicalPosition(f.snapshot, blockAddress(f.identity, 0), 1,
            BRIDGE_AFFINITY.downstream);
        expect(codeOf(back)).toBe('projectionStale');
        expect(reasonOf(back))
            .toBe('the projected run no longer sits where the index recorded it: run-child-order-diverged');
    });

    test('an authorized re-projection is not an unexpected change, and a new generation clears the verdict', () => {
        const f = project(THREE);
        f.root.appendChild(at(f.root, [0, 0]) as HTMLElement);
        expectStale(f.bridge.mapLogicalPosition(f.snapshot, blockAddress(f.identity, 1), 0,
            BRIDGE_AFFINITY.downstream), 'before the re-projection');

        // The renderer rebuilds the whole projection. attach() releases the old observer and starts a new one on the new
        // root, so the mutations authorized rendering made are out of scope rather than evidence of damage.
        f.bridge.attach(f.snapshot, reproject(f, f.snapshot));
        const recovered = f.bridge.mapLogicalPosition(f.snapshot, blockAddress(f.identity, 1), 0,
            BRIDGE_AFFINITY.downstream);
        expect(codeOf(recovered), 'after an authorized re-projection').toBe('ok');

        // Detaching releases the observer and the verdict with the generation.
        f.bridge.detach();
        f.bridge.attach(f.snapshot, reproject(f, f.snapshot));
        expect(codeOf(f.bridge.mapLogicalPosition(f.snapshot, blockAddress(f.identity, 1), 0,
            BRIDGE_AFFINITY.downstream)), 'after detach and re-attach').toBe('ok');
    });

    test('a projection that changed cannot be converted at the allowance that sufficed when it had not', () => {
        const f = project(HELLO, { maxConversionSteps: 21 });
        // 21 is the exact allowance for this conversion while the projection is untouched, and the drain costs nothing
        // when there is no record to drain.
        expect(codeOf(f.bridge.mapDomPosition(at(f.root, [0, 0, 0, 0]), 2, BRIDGE_AFFINITY.downstream))).toBe('ok');

        // A child-list change inside the section that leaves every recorded path intact: no narrower check can see it, so
        // the drain is what refuses it.
        (at(f.root, [0]) as HTMLElement).appendChild(document.createElement('div'));
        const conversion = f.bridge.mapDomPosition(at(f.root, [0, 0, 0, 0]), 2, BRIDGE_AFFINITY.downstream);
        expect(codeOf(conversion)).toBe('oversizeProjection');
        expect(reasonOf(conversion)).toBe('conversionBudgetExceeded');
        if (conversion.ok) {
            throw new Error('the drain should not be affordable once the allowance is spent');
        }
        // Inherited assertion updated for R1-01. The drain runs at the start of the operation, so the change is discovered
        // and charged before the coordinate work begins; the drain's record also invalidates the generation's whole-projection
        // proof, so the run has to be re-proved deterministically. The allowance is the same aggregate: 18 steps are
        // performed, the re-proof attempts 5 more, and the attempted total of 23 is what the reservation refused.
        expect(conversion.steps).toBe(18);
        expect(conversion.limit).toBe(21);
        expect(conversion.counted).toBe(23);
    });

    test('a change outside the projection root does not invalidate the projection', () => {
        const f = project(HELLO, { maxConversionSteps: 21 });
        const outside = document.createElement('div');
        document.body.appendChild(outside);
        // The playground host writes to the container the root sits in, never inside the root, so authorized host work
        // stays outside the observed scope and costs nothing.
        expect(codeOf(f.bridge.mapDomPosition(at(f.root, [0, 0, 0, 0]), 2, BRIDGE_AFFINITY.downstream))).toBe('ok');
        outside.remove();
    });
});

describe('WE-M1.4-P.2c WP1 projection-integrity lifecycle', () => {
    const STALE = 'the projection changed after this generation was published: projection-mutation-detected';

    /** A paragraph whose single run is 1,200 UTF-16 code units long: the long-run case of plan §9. */
    const LONG_RUN = flowDocument([paragraph('p1', [{ text: 'x'.repeat(1200) }])]);

    /** R1-01: runs longer than the 4,096-step conversion allowance, which must still be addressable. */
    const UNITS_5000 = flowDocument([paragraph('p1', [{ text: 'y'.repeat(5000) }])]);
    const UNITS_20000 = flowDocument([paragraph('p1', [{ text: 'z'.repeat(20000) }])]);
    const TWO_LONG_RUNS = flowDocument([
        paragraph('p1', [{ text: 'a'.repeat(6000) }]),
        paragraph('p2', [{ text: 'b'.repeat(6000) }]),
    ]);

    test('the whole-projection proof is established while the candidate projection is prepared', () => {
        // R1-01: verification is part of preparation, not a per-operation memo. The figures below are authored from the
        // fixture: one text run, "Hello" is five UTF-16 units, and the container projects one child slot.
        const f = project(HELLO);
        const verification = f.bridge.verificationSummary();
        expect(verification.preparationRuns).toBe(1);
        expect(verification.preparationTextUnits).toBe(5);
        expect(verification.preparationStructuralChecks).toBe(1);
        expect(verification.integrityProved).toBe(true);
        expect(verification.observerAttached).toBe(true);
        // Nothing has been converted yet, so no conversion has had a proof to reuse and none has re-compared a run.
        expect(verification.proofReuses).toBe(0);
        expect(verification.textComparisons).toBe(0);
        expect(verification.drainRecords).toBe(0);
    });

    test('a completed text proof is reused inside the generation instead of repeated', () => {
        // Inherited assertion updated for R1-01: the comparison was already paid for once, during preparation, so the
        // first conversion of a run is no more expensive than the second. Neither performs a canonical text read.
        const f = project(HELLO);
        const text = at(f.root, [0, 0, 0, 0]) as Text;
        const first = f.bridge.mapDomPosition(text, 2, BRIDGE_AFFINITY.downstream);
        const second = f.bridge.mapDomPosition(text, 3, BRIDGE_AFFINITY.downstream);
        if (!first.ok || !second.ok) {
            throw new Error('both caret positions must be proved: '
                + (first.ok ? '' : first.code + ' ' + first.reason) + ' / '
                + (second.ok ? '' : second.code + ' ' + second.reason));
        }
        expect(second.steps).toBe(first.steps);
        expect(second.delegatedCalls).toBe(first.delegatedCalls);
        const verification = f.bridge.verificationSummary();
        expect(verification.textComparisons).toBe(0);
        expect(verification.proofReuses).toBe(2);
        // The run's structural position is still re-proved every time, so this is a completed proof, not a skipped one.
        expect(verification.preparationRuns).toBe(1);
    });

    test('walking a long run costs a constant per movement, with no per-movement comparison', () => {
        const f = project(LONG_RUN);
        const text = at(f.root, [0, 0, 0, 0]) as Text;
        const first = f.bridge.mapDomPosition(text, 2, BRIDGE_AFFINITY.downstream);
        if (!first.ok) {
            throw new Error('the first caret position in a long run must be provable: ' + first.code + ' ' + first.reason);
        }
        // Ten further movements through the same run, which is what a caret walk through a long paragraph actually does.
        // Inherited assertion updated for R1-01: the 1,200-unit comparison belongs to the generation, not to the first
        // conversion, so every movement costs the same constant and none of them re-scans the run. This is the directive's
        // requirement that a valid long paragraph not be re-scanned for every caret movement, expressed as counts rather
        // than as a timing threshold (plan §9.5).
        for (let offset = 3; offset <= 12; offset += 1) {
            const next = f.bridge.mapDomPosition(text, offset, BRIDGE_AFFINITY.downstream);
            if (!next.ok) {
                throw new Error('caret movement ' + offset + ' should stay affordable: ' + next.code + ' ' + next.reason);
            }
            expect(next.steps, 'caret movement ' + offset).toBe(first.steps);
            expect(next.delegatedCalls, 'caret movement ' + offset).toBe(first.delegatedCalls);
        }
        const verification = f.bridge.verificationSummary();
        expect(verification.preparationTextUnits).toBe(1200);
        expect(verification.textComparisons).toBe(0);
        expect(verification.proofReuses).toBe(11);
    });

    test('the proof is qualified by the projection generation, and the counters are too', () => {
        const f = project(HELLO);
        const first = f.bridge.mapLogicalPosition(f.snapshot, blockAddress(f.identity, 0), 2,
            BRIDGE_AFFINITY.downstream);
        if (!first.ok) {
            throw new Error('the first coordinate must be proved: ' + first.code + ' ' + first.reason);
        }
        // A new projection is a new generation: the proof belongs to the projection that was replaced, so the replacement
        // establishes its own. The integrity counters belong to the generation as well, so they start from zero rather
        // than accumulating across a long session.
        f.bridge.attach(f.snapshot, reproject(f, f.snapshot));
        const second = f.bridge.mapLogicalPosition(f.snapshot, blockAddress(f.identity, 0), 2,
            BRIDGE_AFFINITY.downstream);
        if (!second.ok) {
            throw new Error('the replacement projection must be provable: ' + second.code + ' ' + second.reason);
        }
        expect(second.steps).toBe(first.steps);
        const verification = f.bridge.verificationSummary();
        expect(verification.proofReuses).toBe(1);
        expect(verification.textComparisons).toBe(0);
        expect(verification.preparationRuns).toBe(1);
        expect(verification.preparationTextUnits).toBe(5);
        expect(verification.drainRecords).toBe(0);
        expect(verification.integrityProved).toBe(true);
    });

    test('a drained mutation record releases the generation proof', () => {
        const f = project(HELLO);
        const text = at(f.root, [0, 0, 0, 0]) as Text;
        f.bridge.mapDomPosition(text, 2, BRIDGE_AFFINITY.downstream);
        f.bridge.mapDomPosition(text, 3, BRIDGE_AFFINITY.downstream);
        // The change is somewhere else in the projection, not in this run. The whole-projection proof is released anyway:
        // it covered the generation as it was published, so any change to the generation invalidates it. That is the
        // conservative direction.
        (at(f.root, [0]) as HTMLElement).appendChild(document.createElement('div'));
        const after = f.bridge.mapDomPosition(text, 4, BRIDGE_AFFINITY.downstream);
        expect(codeOf(after)).toBe('projectionStale');
        expect(reasonOf(after)).toBe(STALE);
        const verification = f.bridge.verificationSummary();
        expect(verification.drainRecords).toBe(1);
        expect(verification.integrityProved).toBe(false);
        // The invalidated generation re-proves the run it was asked about, deterministically. The run's text is intact,
        // so the comparison passes and the drain's own verdict is what refuses the coordinate.
        expect(verification.proofReuses).toBe(2);
        expect(verification.textComparisons).toBe(1);
    });

    test('presentation attributes inside the projection invalidate the generation', () => {
        const f = project(HELLO);
        (at(f.root, [0, 0]) as HTMLElement).setAttribute('data-we-probe', 'x');
        // An attribute cannot change which node sits where, so the accepted structural checks would not see it; the
        // observed scope includes attributes because the session's own authorized writes are excluded by the render
        // window below instead of by narrowing what is observed (plan §11 PR-02).
        const result = f.bridge.mapDomPosition(at(f.root, [0, 0, 0, 0]) as Text, 2, BRIDGE_AFFINITY.downstream);
        expect(codeOf(result)).toBe('projectionStale');
        expect(reasonOf(result)).toBe(STALE);
    });

    test('the projection stays observed across an authorized render, with no unobserved publication window', () => {
        // Inherited assertion updated for R1-02. The earlier design suspended the active observer for the duration of a
        // render, which left a window in which a change to the published projection could not be seen at all. The active
        // projection is now protected throughout candidate preparation, and the candidate is observed from the moment
        // preparation begins, so the proof published with it covers a projection that was under observation the whole time
        // it was being written.
        const f = project(HELLO);
        expect(f.bridge.verificationSummary().observerAttached).toBe(true);
        const outcome = reproject(f, f.snapshot);
        // The candidate is observed from the moment preparation begins, so the proof published with it covers a projection
        // that was under observation the whole time it was being written.
        expect(f.bridge.verificationSummary().observerAttached).toBe(true);
        expect(f.bridge.verificationSummary().integrityProved).toBe(true);
        f.bridge.attach(f.snapshot, outcome);
        expect(f.bridge.verificationSummary().observerAttached).toBe(true);
        // From the published projection, an unexpected change is reported again.
        const published = outcome.root as HTMLElement;
        (at(published, [0]) as HTMLElement).appendChild(document.createElement('div'));
        expect(codeOf(f.bridge.mapDomPosition(at(published, [0, 0, 0, 0]) as Text, 2,
            BRIDGE_AFFINITY.downstream))).toBe('projectionStale');
        expect(f.bridge.verificationSummary().drainRecords).toBe(1);
    });

    test('a projection root moved into a different host is refused', async () => {
        // R1-02: renderer-issued provenance is not proof of current structural location, and an observer on the root cannot
        // see a change to the root's own parent list. The published root's relationship to its expected host is therefore
        // validated synchronously, and a root that has moved is a sticky generation fault.
        const hostA = document.createElement('div');
        const hostB = document.createElement('div');
        document.body.appendChild(hostA);
        document.body.appendChild(hostB);
        try {
            const f = project(HELLO, {}, hostA);
            const before = f.bridge.mapDomPosition(at(f.root, [0, 0, 0, 0]) as Text, 2, BRIDGE_AFFINITY.downstream);
            if (!before.ok) {
                throw new Error('the coordinate must be provable before the move: ' + before.code + ' ' + before.reason);
            }
            hostB.appendChild(f.root);
            const after = f.bridge.mapDomPosition(at(f.root, [0, 0, 0, 0]) as Text, 2, BRIDGE_AFFINITY.downstream);
            expect(codeOf(after)).toBe('projectionStale');
            expect(reasonOf(after))
                .toBe('the projection root no longer sits in the host it was published into: projection-root-host-diverged');
            await Promise.resolve();
            expect(f.snapshot.canonicalText().text).toBe(beforeCanonical(f));
        } finally {
            hostA.remove();
            hostB.remove();
        }
    });

    test('a text run longer than the conversion allowance is addressable', () => {
        // Inherited assertion updated for R1-01: this fixture used to be refused with oversizeProjection/conversionBudgetExceeded
        // because the whole-run comparison was charged against maxConversionSteps per conversion. The comparison now
        // belongs to preparation and is charged against the projection allowance, so the run is addressable and each
        // movement costs a constant.
        const f = project(UNITS_5000);
        const text = at(f.root, [0, 0, 0, 0]) as Text;
        const first = f.bridge.mapDomPosition(text, 2, BRIDGE_AFFINITY.downstream);
        if (!first.ok) {
            throw new Error('a 5,000-unit run must be addressable: ' + first.code + ' ' + first.reason);
        }
        expect(first.steps).toBeLessThanOrEqual(4096);
        const verification = f.bridge.verificationSummary();
        expect(verification.preparationTextUnits).toBe(5000);
        expect(verification.integrityProved).toBe(true);
        expect(verification.textComparisons).toBe(0);
    });

    test('a 20,000-unit text run is addressable at every offset', () => {
        // R1-01 requires support for addressable runs exceeding 4,096 UTF-16 units. 20,000 units is well past the
        // conversion allowance and well inside the projection allowance. The offset-map entry allowance counts surrogate
        // pairs, not units, so it is a different measure and is not what bounds this run.
        const f = project(UNITS_20000);
        const text = at(f.root, [0, 0, 0, 0]) as Text;
        for (const offset of [0, 1, 4096, 10000, 19999]) {
            const atOffset = f.bridge.mapDomPosition(text, offset, BRIDGE_AFFINITY.downstream);
            if (!atOffset.ok) {
                throw new Error('offset ' + offset + ' of a 20,000-unit run must be addressable: '
                    + atOffset.code + ' ' + atOffset.reason);
            }
            expect(atOffset.steps).toBeLessThanOrEqual(4096);
        }
        // verificationSummary is a snapshot of the counters, so it is read after the work it describes.
        const verification = f.bridge.verificationSummary();
        expect(verification.preparationTextUnits).toBe(20000);
        expect(verification.integrityProved).toBe(true);
        expect(verification.proofReuses).toBe(5);
        expect(verification.textComparisons).toBe(0);
    });

    test('repeated navigation in one long run, and alternating navigation between two long runs, stays constant', () => {
        // R1-01: the proof is per generation rather than per run, so alternating between two long runs cannot thrash it
        // into a whole-run comparison per movement.
        const f = project(TWO_LONG_RUNS);
        const firstRun = at(f.root, [0, 0, 0, 0]) as Text;
        const secondRun = at(f.root, [0, 1, 0, 0]) as Text;
        for (let i = 0; i < 8; i += 1) {
            const a = f.bridge.mapDomPosition(firstRun, 3, BRIDGE_AFFINITY.downstream);
            if (!a.ok) {
                throw new Error('navigation in the first long run must stay affordable: ' + a.code + ' ' + a.reason);
            }
            const b = f.bridge.mapDomPosition(secondRun, 4, BRIDGE_AFFINITY.downstream);
            if (!b.ok) {
                throw new Error('navigation in the second long run must stay affordable: ' + b.code + ' ' + b.reason);
            }
            expect(a.steps).toBeLessThanOrEqual(4096);
            expect(b.steps).toBeLessThanOrEqual(4096);
        }
        const verification = f.bridge.verificationSummary();
        expect(verification.preparationTextUnits).toBe(12000);
        expect(verification.textComparisons).toBe(0);
        expect(verification.proofReuses).toBe(16);
    });

    test('a same-length unexpected text change and a Unicode-changing text change both release the generation proof', () => {
        // R1-01: the generation proof is not a length check. A mutation that keeps the UTF-16 length identical, and one
        // that changes how the text maps onto Unicode coordinates, are both discovered by the drained record and then
        // refused by the deterministic re-comparison.
        const sameLength = project(HELLO);
        const sameNode = at(sameLength.root, [0, 0, 0, 0]) as Text;
        sameNode.data = 'Hellx';
        const sameResult = sameLength.bridge.mapDomPosition(sameNode, 2, BRIDGE_AFFINITY.downstream);
        expect(codeOf(sameResult)).toBe('projectionStale');
        expect(reasonOf(sameResult))
            .toBe('the projected text no longer matches the canonical text the index recorded:'
                + ' run-text-content-diverged');
        expect(sameLength.bridge.verificationSummary().integrityProved).toBe(false);
        expect(sameLength.bridge.verificationSummary().textComparisons).toBe(1);

        const unicode = project(HELLO);
        const unicodeNode = at(unicode.root, [0, 0, 0, 0]) as Text;
        // Same UTF-16 length as "Hello", different Unicode coordinate mapping: a combining mark replaces a base letter,
        // so the code-point count changes while the UTF-16 unit count does not.
        unicodeNode.data = 'He\u0300lo';
        const unicodeResult = unicode.bridge.mapDomPosition(unicodeNode, 2, BRIDGE_AFFINITY.downstream);
        expect(codeOf(unicodeResult)).toBe('projectionStale');
        expect(reasonOf(unicodeResult))
            .toBe('the projected text no longer matches the canonical text the index recorded:'
                + ' run-text-content-diverged');
        expect(unicode.bridge.verificationSummary().textComparisons).toBe(1);
    });
});

// ------------------------------------------------------------------ WE-M1.4-P.4.2b-R1 F-P42b-02: the pending deviation classified
//
// `projectionIntegrity` says whether the projection may be trusted; the counts say *what* the browser did to it, which is
// what lets the transaction dispatcher tell a composition's own composing text apart from a restructure. The classification
// must not become a way of trusting a damaged projection, so each case below also asserts that the verdict itself is unchanged.

describe('WE-M1.4-P.4.2b-R1 projection mutation kinds', () => {
    test('an untouched projection reports no deviation of any kind', () => {
        const f = project(HELLO);
        expect(f.bridge.projectionMutationKinds()).toEqual({
            characterData: 0, childList: 0, attributes: 0, textInsertions: 0, insertedTextUnits: 0,
        });
        expect(f.bridge.verificationSummary().integrityProved).toBe(true);
    });

    test('a native composition writes text in place, which is a text-only deviation', () => {
        const f = project(HELLO);
        const run = at(f.root, [0, 0, 0, 0]) as Text;
        // The shape of what an IME does to the projection: the text node the caret sits in changes, and no node is added,
        // removed or reattributed anywhere in the observed subtree.
        run.data = 'Hello한';

        expect(f.bridge.projectionMutationKinds()).toEqual({
            characterData: 1, childList: 0, attributes: 0, textInsertions: 0, insertedTextUnits: 0,
        });
        // Classifying the deviation does not excuse it: the generation's proof is still released, and the integrity verdict
        // is still not-ok. The dispatcher's exemption is a separate, narrower decision made against its own record.
        expect(f.bridge.verificationSummary().integrityProved).toBe(false);
        expect(f.bridge.projectionIntegrity().ok).toBe(false);
    });

    test('a structural deviation is reported as structure, not text', () => {
        const f = project(HELLO);
        (at(f.root, [0]) as HTMLElement).appendChild(document.createElement('div'));

        const kinds = f.bridge.projectionMutationKinds();
        expect(kinds.childList).toBe(1);
        expect(kinds.characterData).toBe(0);
        expect(kinds.attributes).toBe(0);
        // WE-M1.4-P.4.2b-R2: an added element is structure, and it is not the structure a composition is allowed to
        // borrow - the counts below are what the dispatcher compares `childList` against.
        expect(kinds.textInsertions).toBe(0);
        expect(kinds.insertedTextUnits).toBe(0);
    });

    test('a composition into a run with no text node creates that node, which is text creation (WE-M1.4-P.4.2b-R2)', () => {
        const f = project(flowDocument([paragraph('p1', [])]));
        // The shape Chromium produces when the caret sits in an empty paragraph: it appends a text node to the projected
        // run, removes nothing, and only then writes the composing buffer into it. Under the R1 rule this deviation was
        // plain structure, so the composition was refused and its text discarded by the recovery.
        (at(f.root, [0, 0, 0]) as HTMLElement).appendChild(document.createTextNode('h'));

        const kinds = f.bridge.projectionMutationKinds();
        expect(kinds.childList).toBe(1);
        expect(kinds.textInsertions).toBe(1);
        expect(kinds.insertedTextUnits).toBe(1);
        // The generation is still refused for every other request; only a composition's own commit may be attributed to it.
        expect(f.bridge.projectionIntegrity().ok).toBe(false);
    });

    test('a structural deviation that removes or replaces a node is never text creation (WE-M1.4-P.4.2b-R2)', () => {
        const f = project(HELLO);
        const run = at(f.root, [0, 0, 0, 0]) as Text;
        // A replacement node: the same text appears, but a node was removed, so the projection was restructured rather
        // than written into.
        run.parentNode!.replaceChild(document.createTextNode('Hello'), run);

        const kinds = f.bridge.projectionMutationKinds();
        expect(kinds.childList).toBe(1);
        expect(kinds.textInsertions).toBe(0);
        expect(kinds.insertedTextUnits).toBe(0);
    });

    test('a presentation attribute change is reported as an attribute deviation', () => {
        const f = project(HELLO);
        (at(f.root, [0, 0]) as HTMLElement).setAttribute('data-probe', '1');

        const kinds = f.bridge.projectionMutationKinds();
        expect(kinds.attributes).toBe(1);
        expect(kinds.characterData).toBe(0);
        expect(kinds.childList).toBe(0);
    });

    test('the classification belongs to the generation, so it outlives the record queue', () => {
        const f = project(HELLO);
        const run = at(f.root, [0, 0, 0, 0]) as Text;
        run.data = 'Hello한';
        expect(f.bridge.projectionMutationKinds().characterData).toBe(1);
        // WE-M1.4-P.4.2b-R1 asserted that the second call saw nothing, because `takeRecords()` is the drain. That reading
        // only ever worked while every event was dispatched inside one synchronous task: the observer's callback empties the
        // queue at the next microtask checkpoint, and in a real browser that checkpoint always falls before the terminal
        // composition event reaches the transaction dispatcher. A queue-limited reading therefore reported a text-only
        // deviation as *no* deviation, which is what made every real native composition refuse. The classification is now
        // released with the projection generation instead.
        expect(f.bridge.projectionMutationKinds()).toEqual({
            characterData: 1, childList: 0, attributes: 0, textInsertions: 0, insertedTextUnits: 0,
        });
        // The safety guarantee the R1 test carried is preserved unchanged: classifying the deviation never excuses it. The
        // generation's proof is released, the integrity verdict still refuses, and the records are counted once.
        expect(f.bridge.projectionIntegrity().ok).toBe(false);
        expect(f.bridge.verificationSummary().integrityProved).toBe(false);
        expect(f.bridge.verificationSummary().drainRecords).toBe(1);
    });

    test('a deviation the observer callback delivered is still classified (WE-M1.4-P.4.2b-R2)', async () => {
        const f = project(HELLO);
        const run = at(f.root, [0, 0, 0, 0]) as Text;
        run.data = 'Hello한';
        // Yield so the observer's own callback is the first witness, which is the order a real browser uses. The queue is
        // empty by the time the dispatcher asks, so this is the case that used to return {0, 0, 0}.
        await new Promise<void>((resolve) => { setTimeout(resolve, 0); });
        expect(f.bridge.projectionMutationKinds()).toEqual({
            characterData: 1, childList: 0, attributes: 0, textInsertions: 0, insertedTextUnits: 0,
        });
        expect(f.bridge.projectionIntegrity().ok).toBe(false);
    });

    test('a structural deviation the callback delivered is still structure, and still refuses a commit', async () => {
        const f = project(HELLO);
        (at(f.root, [0]) as HTMLElement).appendChild(document.createElement('div'));
        await new Promise<void>((resolve) => { setTimeout(resolve, 0); });
        const kinds = f.bridge.projectionMutationKinds();
        expect(kinds.childList).toBe(1);
        expect(kinds.characterData).toBe(0);
        // The exemption is scoped to text the composition itself created, so a structural deviation that created no text
        // is refused: `childList === textInsertions` is the gate, and it fails here.
        expect(kinds.textInsertions).toBe(0);
        expect(kinds.childList === kinds.textInsertions && kinds.attributes === 0).toBe(false);
    });

    test('a replacement projection releases the classification with the generation', async () => {
        const f = project(HELLO);
        const run = at(f.root, [0, 0, 0, 0]) as Text;
        run.data = 'Hello한';
        await new Promise<void>((resolve) => { setTimeout(resolve, 0); });
        expect(f.bridge.projectionMutationKinds().characterData).toBe(1);
        // The next projection is a different generation: its observer starts fresh, so the previous generation's deviation
        // cannot be carried into it and cannot be attributed to a composition the new generation never had.
        f.bridge.attach(f.snapshot, reproject(f, f.snapshot));
        expect(f.bridge.projectionMutationKinds()).toEqual({
            characterData: 0, childList: 0, attributes: 0, textInsertions: 0, insertedTextUnits: 0,
        });
    });
});
