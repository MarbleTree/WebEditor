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
import { loadDocument, createSnapshot, resolvePosition } from '../../src/index';
import { FlowRenderer, RenderOutcome } from '../src/renderer';
import { EditorSession } from '../src/session';
import { CoordinateBridge, BRIDGE_AFFINITY, BridgeConversion } from '../src/bridge';
import { allowancesOf, PRESENTATION_ALLOWANCE_KEYS, PresentationAllowances } from '../src/limits';
import { buildOffsetMap } from '../src/offsetMap';
import { SnapshotAddress } from '../../src/traversal/types';
import { Snapshot } from '../../src/snapshot/snapshot';

// The engine module the bridge is injected with. `resolvePosition` is the published caret authority.
const ENGINE = {
    loadDocument: loadDocument,
    createSnapshot: createSnapshot,
    registerRoot: () => true,
    disposeRoot: () => true,
    resolvePosition: resolvePosition,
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
 * attached is not the projection in force (the same rule the session and renderer tests observe).
 */
const attached: HTMLElement[] = [];

function project(documentText: object, overrides?: Partial<PresentationAllowances>): Fixture {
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
    document.body.appendChild(root);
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
// cover. Inventory: 7 addressable nodes + 1 container record + 3 run records + 3 pair entries = 14.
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
        expect(result.lowerBound).toBe(1);
        expect(result.upperBound).toBe(2);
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
        // boundary is what is reported.
        for (const [utf16Offset, pairStart] of [[1, 0], [4, 3]] as const) {
            const pair = f.bridge.mapDomPosition(text, utf16Offset, BRIDGE_AFFINITY.downstream);
            if (pair.ok) {
                throw new Error('a surrogate interior must never be adopted as a coordinate');
            }
            expect(pair.code).toBe('invalidPosition');
            expect(pair.lowerBound).toBe(pairStart);
            expect(pair.upperBound).toBe(pairStart + 1);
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
        // One container record, one addressable container element, one affordance node, no runs and no pair entries.
        expect(summary.containers).toBe(1);
        expect(summary.runs).toBe(0);
        expect(summary.addressableNodes).toBe(2);
        expect(summary.pairIndexEntries).toBe(0);
        expect(summary.entriesUsed).toBe(3);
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
        expect(shapes[0]).toBe('[1,1,3,0,5]');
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
        const f = project(THREE_PAIRS, { maxBridgeIndexEntries: 14 });
        const summary = f.bridge.indexSummary();
        expect(summary.available).toBe(true);
        expect(summary.containers).toBe(1);
        expect(summary.runs).toBe(3);
        expect(summary.addressableNodes).toBe(7);
        expect(summary.pairIndexEntries).toBe(3);
        expect(summary.entriesUsed).toBe(14);
        expect(summary.entryAllowance).toBe(14);
    });

    test('one entry less than the aggregate inventory refuses the whole index', () => {
        const f = project(THREE_PAIRS, { maxBridgeIndexEntries: 13 });
        const summary = f.bridge.indexSummary();
        expect(summary.available).toBe(false);
        expect(summary.code).toBe('oversizeProjection');
        expect(summary.reason).toBe('aggregateIndexBudgetExceeded');
        expect(summary.countedEntries).toBe(14);
        expect(codeOf(f.bridge.mapDomPosition(at(f.root, [0, 0, 0, 0]), 1, BRIDGE_AFFINITY.downstream)))
            .toBe('oversizeProjection');
    });

    test('each run is individually valid where the aggregate is not', () => {
        // The same three runs, each with a per-run allowance that comfortably covers it on its own.
        for (const run of ['A\ud83d\ude0dB', 'C\ud83d\ude0dD', 'E\ud83d\ude0dF']) {
            const alone = buildOffsetMap(run, { maxBridgeIndexEntries: 2, maxConversionSteps: 4096 });
            expect(alone.ok).toBe(true);
        }
        // Together they need 14 entries, so an aggregate of 13 refuses the projection.
        expect(project(THREE_PAIRS, { maxBridgeIndexEntries: 13 }).bridge.indexSummary().available).toBe(false);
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
        // The charged inventory for a run's text node: provenance lookup 1, ancestor walk 4 (text, run wrapper, block,
        // section), container lookup 1, run lookup 1, and the offset map's own comparisons. 'Hello' is BMP-only, so the
        // map costs none.
        const exact = project(HELLO, { maxConversionSteps: 7 });
        const result = exact.bridge.mapDomPosition(at(exact.root, [0, 0, 0, 0]), 2, BRIDGE_AFFINITY.downstream);
        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.steps).toBe(7);
            expect(result.delegatedCalls).toBe(1);
        }

        const short = project(HELLO, { maxConversionSteps: 6 });
        const refusedConversion = short.bridge.mapDomPosition(at(short.root, [0, 0, 0, 0]), 2,
            BRIDGE_AFFINITY.downstream);
        expect(codeOf(refusedConversion)).toBe('oversizeProjection');
        expect(reasonOf(refusedConversion)).toBe('conversionBudgetExceeded');
        if (!refusedConversion.ok) {
            expect(refusedConversion.steps).toBe(7);
            expect(refusedConversion.limit).toBe(6);
        }
    });

    test('the map\'s comparisons are charged into the same budget as the bridge\'s own work', () => {
        // A run with surrogate pairs costs the map real comparisons, so the total is above the fixed overhead.
        const f = project(SURROGATE, { maxConversionSteps: 8 });
        const result = f.bridge.mapDomPosition(at(f.root, [0, 0, 0, 0]), 3, BRIDGE_AFFINITY.downstream);
        expect(result.ok).toBe(true);
        expect(result.steps).toBe(8);

        const short = project(SURROGATE, { maxConversionSteps: 7 });
        expect(reasonOf(short.bridge.mapDomPosition(at(short.root, [0, 0, 0, 0]), 3,
            BRIDGE_AFFINITY.downstream))).toBe('conversionBudgetExceeded');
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

    test('the allowance inventory has ten keys', () => {
        expect(PRESENTATION_ALLOWANCE_KEYS.length).toBe(10);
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
        expect(summary!.entriesUsed).toBe(5);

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
