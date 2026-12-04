// WE-M1.3-R1 (CP-02): structural vocabulary membership.
//
// structuralPathKey proved a step's container by asking whether the container-child registry had a
// value for it. A plain object lookup walks the prototype chain, so inherited JavaScript property
// names such as `constructor`, `toString` and `valueOf` passed the proof and were rendered into a
// key, which is how a caller-supplied container name could reach the closed vocabulary the key is
// meant to draw from. Membership is now an own-property test, so the vocabulary is closed and only
// the containers the traversal can actually name acquire a key. Exact structural path comparison is
// unchanged: it still compares the container and index of every step by value.
import { describe, test, expect } from 'vitest';
import { loadDocument, createSnapshot, findById, createPosition, resolvePosition, comparePositions, normalizePosition, moveCursor, createSelection, getSelectionRange, collapseSelection, selectRange } from '../src/api';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress, StructuralPath, CONTAINER_CHILD, addressText, structuralPathKey, structuralPathsEqual } from '../src/traversal/types';
import { SELECTION_STATUS, DocumentPosition, DocumentSelection } from '../src/selection/types';

function own(text: string): Snapshot {
    const made = createSnapshot(loadDocument(text, null).document as DocumentModel, null);

    if (!made.ok || made.snapshot === null) {
        throw new Error('the model must be accepted as a snapshot');
    }

    return made.snapshot;
}

function address(snapshot: Snapshot, id: string): SnapshotAddress {
    const found = findById(snapshot, id, null);

    if (found.status !== 'found' || found.address === null) {
        throw new Error('the block ' + id + ' must resolve: ' + found.status);
    }

    return found.address;
}

const source = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"abcdef"},{"type":"lineBreak"},{"text":"gh"}]},{"id":"hr","type":"horizontalRule"}]}]}';

const snapshot = own(source);

function pathOf(steps: unknown[]): StructuralPath {
    return steps as unknown as StructuralPath;
}

function forgedAddress(steps: unknown[]): SnapshotAddress {
    return { snapshotId: snapshot.identity, path: pathOf(steps) } as unknown as SnapshotAddress;
}

/** The status each of the nine public entry points gives a position. */
function statuses(position: DocumentPosition): string[] {
    const selection = { anchor: position, focus: position } as unknown as DocumentSelection;

    return [
        createPosition(snapshot, { container: position.container, offset: position.offset, affinity: position.affinity }).status,
        resolvePosition(snapshot, position).status,
        comparePositions(snapshot, position, position).status,
        normalizePosition(snapshot, position, null).status,
        moveCursor(snapshot, position, 'forward', null).status,
        createSelection(snapshot, position, position).status,
        getSelectionRange(snapshot, selection).status,
        collapseSelection(snapshot, selection, 'anchor', null).status,
        selectRange(snapshot, selection, null).status,
    ];
}

const INHERITED_NAMES = ['constructor', 'toString', 'valueOf', 'hasOwnProperty', 'isPrototypeOf', 'prototype', '__proto__'];

describe('inherited property names are outside the structural vocabulary', () => {
    for (const name of INHERITED_NAMES) {
        const steps = [{ container: name, index: 0 }];

        test(name + ' has no structural key', () => {
            expect(structuralPathKey(pathOf(steps))).toBe(null);
            expect(Object.hasOwn(CONTAINER_CHILD, name)).toBe(false);
        });

        test(name + ' refuses at every entry point', () => {
            const every = statuses({ container: forgedAddress(steps), offset: 0, affinity: 'downstream' } as unknown as DocumentPosition);
            expect(every.length).toBe(9);

            for (const status of every) {
                expect(status).not.toBe(SELECTION_STATUS.ok);
            }
        });
    }

    test('a container name written with the key separators is refused', () => {
        expect(structuralPathKey(pathOf([{ container: 'blocks:0;sections', index: 0 }]))).toBe(null);
    });

    test('an empty container name is refused', () => {
        expect(structuralPathKey(pathOf([{ container: '', index: 0 }]))).toBe(null);
    });
});

describe('the closed vocabulary still keys every container the traversal can name', () => {
    const vocabulary = ['sections', 'blocks', 'content', 'items', 'rows', 'columns', 'cells', 'marks'];

    for (const name of vocabulary) {
        test(name + ' keys as ' + name + ':0;', () => {
            expect(structuralPathKey(pathOf([{ container: name, index: 0 }]))).toBe(name + ':0;');
        });
    }

    test('a nested path over the vocabulary keys injectively', () => {
        const nested = [
            { container: 'sections', index: 0 },
            { container: 'blocks', index: 0 },
            { container: 'content', index: 1 },
            { container: 'marks', index: 2 },
        ];
        expect(structuralPathKey(pathOf(nested))).toBe('sections:0;blocks:0;content:1;marks:2;');
    });

    test('the empty path keys as the document root', () => {
        expect(structuralPathKey(pathOf([]))).toBe('');
    });

    test('a malformed index is refused whatever the container', () => {
        expect(structuralPathKey(pathOf([{ container: 'blocks', index: -1 }]))).toBe(null);
        expect(structuralPathKey(pathOf([{ container: 'blocks', index: 1.5 }]))).toBe(null);
        expect(structuralPathKey(pathOf([{ container: 'blocks', index: Number.MAX_SAFE_INTEGER + 1 }]))).toBe(null);
    });

    test('two different paths never share a key', () => {
        const first = pathOf([{ container: 'blocks', index: 1 }, { container: 'content', index: 0 }]);
        const second = pathOf([{ container: 'blocks', index: 10 }]);
        expect(structuralPathKey(first)).toBe('blocks:1;content:0;');
        expect(structuralPathKey(second)).toBe('blocks:10;');
        expect(structuralPathsEqual(first, second)).toBe(false);
    });
});

describe('exact structural path comparison is unchanged by the vocabulary proof', () => {
    const inherited = pathOf([{ container: 'constructor', index: 0 }]);
    const other = pathOf([{ container: 'toString', index: 0 }]);
    const valid = pathOf([{ container: 'sections', index: 0 }, { container: 'blocks', index: 1 }]);

    test('a path equals itself whatever its container name', () => {
        expect(structuralPathsEqual(inherited, inherited)).toBe(true);
        expect(structuralPathsEqual(valid, valid)).toBe(true);
    });

    test('two inherited names at the same index are not equal', () => {
        expect(structuralPathsEqual(inherited, other)).toBe(false);
    });

    test('equality still compares the index at every step', () => {
        expect(structuralPathsEqual(pathOf([{ container: 'blocks', index: 0 }]), pathOf([{ container: 'blocks', index: 1 }]))).toBe(false);
    });

    test('equality still compares the length', () => {
        expect(structuralPathsEqual(pathOf([{ container: 'blocks', index: 0 }]), pathOf([{ container: 'blocks', index: 0 }, { container: 'content', index: 0 }]))).toBe(false);
    });

    test('the display rendering is untouched by the vocabulary proof', () => {
        expect(addressText(inherited)).toBe('constructor[0]');
        expect(addressText(pathOf([{ container: 'constructor', index: 0 }, { container: 'constructor', index: 1 }]))).toBe('constructor[0].constructor[1]');
    });
});

describe('a real address still resolves through the story index', () => {
    const paragraph = address(snapshot, 'p1');

    test('the paragraph path resolves at every entry point', () => {
        const every = statuses({ container: paragraph, offset: 2, affinity: 'downstream' } as unknown as DocumentPosition);
        expect(every.length).toBe(9);

        for (const status of every) {
            expect(status).toBe(SELECTION_STATUS.ok);
        }
    });

    test('the story key of that paragraph is the nested path key', () => {
        expect(structuralPathKey(paragraph.path)).toBe('sections:0;blocks:0;');
    });

    test('a path with an inherited container name never names that paragraph', () => {
        const forged = forgedAddress([{ container: 'constructor', index: 0 }, { container: 'blocks', index: 0 }]);
        const content = selectRange(snapshot, {
            anchor: { container: forged, offset: 0, affinity: 'downstream' },
            focus: { container: paragraph, offset: 2, affinity: 'upstream' },
        } as unknown as DocumentSelection, null);
        expect(content.status).not.toBe(SELECTION_STATUS.ok);
        expect(content.fragments.length).toBe(0);
        expect(content.diagnostics.some((finding) => finding.code === 'selection.containerUnresolved')).toBe(true);
    });
});
