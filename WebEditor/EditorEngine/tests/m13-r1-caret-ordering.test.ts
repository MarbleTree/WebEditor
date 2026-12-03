// WE-M1.3-R1 (M13-F01): caret boundary ordering.
//
// The caret array a text-bearing container hands the cursor layer must be numerically ascending and
// duplicate-free. Sorting a plain number array without a comparator is lexicographical, so '10' sorts
// before '2' and the walk stops at a boundary that is not one. Every assertion here is checked against
// an oracle computed in this file from the authored inline content, so the ordering rule is tested
// rather than restated from the implementation.
import { describe, test, expect } from 'vitest';
import { loadDocument, createSnapshot, findById, moveCursor, normalizePosition, createPosition } from '../src/api';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { SELECTION_STATUS, DocumentPosition } from '../src/selection/types';
import { StoryEntry, entryForAddress, caretAt, caretOffsetsOf, storyIndexOf } from '../src/selection/story';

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

interface AuthoredInline {
    readonly text: string | null;
    readonly inline: string | null;
    readonly marks: string[] | null;
}

/** One paragraph authored exactly as the oracle below expects it. */
function paragraphJson(id: string, occurrences: AuthoredInline[]): string {
    const parts: string[] = [];

    for (const occurrence of occurrences) {
        let json = occurrence.text !== null ? '{"text":' + JSON.stringify(occurrence.text) + '}' : '{"type":' + JSON.stringify(occurrence.inline as string) + '}';

        if (occurrence.marks !== null) {
            json = json.substring(0, json.length - 1) + ',"marks":' + JSON.stringify(occurrence.marks) + '}';
        }

        parts.push(json);
    }

    return '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"' + id + '","type":"paragraph","content":[' + parts.join(',') + ']}]}]}';
}

/** Unicode code points, the unit a text run contributes to a logical length. */
function codePoints(text: string): number {
    let count = 0;

    for (const unused of text) {
        count += 1;
    }

    return count;
}

/** Code-point offsets at which a cluster starts, from the runtime segmenter alone. */
function graphemeStarts(text: string): number[] {
    const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
    const starts: number[] = [];
    let offset = 0;

    for (const part of segmenter.segment(text)) {
        starts.push(offset);
        let count = 0;

        for (const unused of part.segment) {
            count += 1;
        }

        offset += count;
    }

    return starts;
}

/** The caret offsets the contract requires: cluster edges inside runs, occurrence edges elsewhere. */
function expectedCarets(occurrences: AuthoredInline[]): number[] {
    const found = new Set<number>();
    found.add(0);
    let offset = 0;

    for (const occurrence of occurrences) {
        if (occurrence.text !== null) {
            for (const start of graphemeStarts(occurrence.text)) {
                found.add(offset + start);
            }

            const length = codePoints(occurrence.text);
            found.add(offset + length);
            offset += length;
        } else {
            found.add(offset);
            found.add(offset + 1);
            offset += 1;
        }
    }

    const list: number[] = [];

    for (const value of found) {
        list.push(value);
    }

    list.sort((first, second) => first - second);

    return list;
}

function caretOf(snapshot: Snapshot, id: string): number[] {
    const entry = entryForAddress(storyIndexOf(snapshot), address(snapshot, id));

    if (entry === null) {
        throw new Error('the paragraph must be in the story');
    }

    const caret = caretOffsetsOf(entry);

    if (caret === null) {
        throw new Error('the runtime must offer a segmenter');
    }

    const list: number[] = [];

    for (const value of caret) {
        list.push(value);
    }

    return list;
}

function entryOf(snapshot: Snapshot, id: string): StoryEntry {
    const entry = entryForAddress(storyIndexOf(snapshot), address(snapshot, id));

    if (entry === null) {
        throw new Error('the paragraph must be in the story');
    }

    return entry;
}

describe('caret offsets order numerically past a single digit', () => {
    for (const length of [12, 105, 1005]) {
        test('a plain paragraph of ' + length + ' units keeps every caret in numeric order', () => {
            const occurrences: AuthoredInline[] = [{ text: 'a'.repeat(length), inline: null, marks: null }];
            const snapshot = own(paragraphJson('p1', occurrences));
            const caret = caretOf(snapshot, 'p1');

            expect(caret).toEqual(expectedCarets(occurrences));
            expect(caret.length).toBe(length + 1);
            expect(caret[0]).toBe(0);
            expect(caret[length]).toBe(length);

            for (let step = 1; step < caret.length; step += 1) {
                expect(caret[step]).toBeGreaterThan(caret[step - 1]);
            }

            const entry = entryOf(snapshot, 'p1');
            expect(entry.logicalLength).toBe(length);
            expect(caret[caret.length - 1]).toBe(entry.logicalLength);
        });
    }
});

describe('caret boundaries cross the ten-offset boundary with mixed Unicode', () => {
    const occurrences: AuthoredInline[] = [
        { text: 'cafe\u0301', inline: null, marks: null },
        { text: '\uD83D\uDC4C\uD83C\uDFFF', inline: null, marks: null },
        { text: '\uD83C\uDDEF\uD83C\uDDF2', inline: null, marks: null },
        { text: 'a\u200Db\u200Dc', inline: null, marks: null },
        { text: '\uE0100\uFE0F', inline: null, marks: null },
    ];
    const snapshot = own(paragraphJson('p1', occurrences));
    const caret = caretOf(snapshot, 'p1');

    test('the caret list equals the oracle across the offsets above nine', () => {
        expect(caret).toEqual(expectedCarets(occurrences));
    });

    test('clusters merge so the caret list is shorter than the code-point count plus one', () => {
        const entry = entryOf(snapshot, 'p1');
        expect(caret.length).toBeLessThan(entry.logicalLength + 1);
        expect(caret[caret.length - 1]).toBe(entry.logicalLength);
    });

    test('offsets inside a cluster are not carets and offsets above nine are judged the same way', () => {
        const entry = entryOf(snapshot, 'p1');
        const expected = expectedCarets(occurrences);

        for (let offset = 0; offset <= entry.logicalLength; offset += 1) {
            expect(caretAt(entry, offset)).toBe(expected.indexOf(offset) >= 0);
        }
    });

    test('a cluster is never split because formatting changes between runs', () => {
        const formatted: AuthoredInline[] = [
            { text: 'ab\u200D', inline: null, marks: null },
            { text: '\uD83D\uDC4C', inline: null, marks: ['bold'] },
            { text: 'cd', inline: null, marks: null },
        ];
        const made = own(paragraphJson('p1', formatted));
        expect(caretOf(made, 'p1')).toEqual(expectedCarets(formatted));
    });
});

describe('adjacent formatted runs keep a caret at every run join', () => {
    const occurrences: AuthoredInline[] = [
        { text: 'aaaa', inline: null, marks: ['bold'] },
        { text: 'bbbbbbbbbb', inline: null, marks: ['italic'] },
        { text: 'cccccccccc', inline: null, marks: null },
    ];
    const snapshot = own(paragraphJson('p1', occurrences));
    const caret = caretOf(snapshot, 'p1');

    test('the run joins at four and fourteen are carets', () => {
        expect(caret).toEqual(expectedCarets(occurrences));
        expect(caret.indexOf(4)).toBeGreaterThan(-1);
        expect(caret.indexOf(14)).toBeGreaterThan(-1);
        expect(caret[caret.length - 1]).toBe(24);
    });

    test('every caret above nine is reachable by one forward step from the caret before it', () => {
        const container = address(snapshot, 'p1');

        for (let step = 1; step < caret.length; step += 1) {
            const moved = moveCursor(snapshot, { container, offset: caret[step - 1], affinity: 'downstream' }, 'forward', null);
            expect(moved.status).toBe(SELECTION_STATUS.ok);
            expect((moved.position as DocumentPosition).offset).toBe(caret[step]);
        }
    });
});

describe('atomic inline occurrences and line breaks contribute both boundaries', () => {
    const occurrences: AuthoredInline[] = [
        { text: 'ab', inline: null, marks: null },
        { text: null, inline: 'tab', marks: null },
        { text: 'cd', inline: null, marks: null },
        { text: null, inline: 'lineBreak', marks: null },
        { text: 'ef', inline: null, marks: null },
    ];
    const snapshot = own(paragraphJson('p1', occurrences));
    const caret = caretOf(snapshot, 'p1');

    test('the caret list is the oracle and every atomic edge is present', () => {
        expect(caret).toEqual(expectedCarets(occurrences));
        expect(caret.indexOf(2)).toBeGreaterThan(-1);
        expect(caret.indexOf(3)).toBeGreaterThan(-1);
        expect(caret.indexOf(5)).toBeGreaterThan(-1);
        expect(caret.indexOf(6)).toBeGreaterThan(-1);
    });

    test('an atomic occurrence has no interior position', () => {
        const entry = entryOf(snapshot, 'p1');
        expect(caretAt(entry, 2)).toBe(true);
        expect(caretAt(entry, 3)).toBe(true);
        expect(caret.indexOf(3)).toBe(caret.indexOf(2) + 1);
        expect(caret.length).toBe(9);
    });

    test('forward movement steps over the atomic occurrence in one move', () => {
        const container = address(snapshot, 'p1');
        const moved = moveCursor(snapshot, { container, offset: 2, affinity: 'downstream' }, 'forward', null);
        expect(moved.status).toBe(SELECTION_STATUS.ok);
        expect((moved.position as DocumentPosition).offset).toBe(3);
        const further = moveCursor(snapshot, moved.position as DocumentPosition, 'forward', null);
        expect(further.status).toBe(SELECTION_STATUS.ok);
        expect((further.position as DocumentPosition).offset).toBe(4);
    });
});

describe('movement walks every caret boundary in both directions', () => {
    const occurrences: AuthoredInline[] = [
        { text: 'a\u0301bc\u0301', inline: null, marks: null },
        { text: null, inline: 'tab', marks: null },
        { text: '\uD83D\uDC4C\uD83C\uDFFFde', inline: null, marks: null },
    ];
    const snapshot = own(paragraphJson('p1', occurrences));
    const container = address(snapshot, 'p1');
    const caret = caretOf(snapshot, 'p1');

    test('forward movement visits every caret boundary then reports the document end', () => {
        let position = { container, offset: caret[0], affinity: 'downstream' } as DocumentPosition;

        for (let step = 1; step < caret.length; step += 1) {
            const moved = moveCursor(snapshot, position, 'forward', null);
            expect(moved.status).toBe(SELECTION_STATUS.ok);
            expect((moved.position as DocumentPosition).offset).toBe(caret[step]);
            position = moved.position as DocumentPosition;
        }

        const beyond = moveCursor(snapshot, position, 'forward', null);
        expect(beyond.status).toBe(SELECTION_STATUS.boundary);
    });

    test('backward movement visits every caret boundary then reports the document start', () => {
        let position = { container, offset: caret[caret.length - 1], affinity: 'upstream' } as DocumentPosition;

        for (let step = caret.length - 2; step >= 0; step -= 1) {
            const moved = moveCursor(snapshot, position, 'backward', null);
            expect(moved.status).toBe(SELECTION_STATUS.ok);
            expect((moved.position as DocumentPosition).offset).toBe(caret[step]);
            position = moved.position as DocumentPosition;
        }

        const before = moveCursor(snapshot, position, 'backward', null);
        expect(before.status).toBe(SELECTION_STATUS.boundary);
    });

    test('a logical round trip returns the offset it started from', () => {
        for (const offset of caret) {
            const forward = moveCursor(snapshot, { container, offset, affinity: 'downstream' }, 'forward', null);

            if (forward.status !== SELECTION_STATUS.ok) {
                expect(offset).toBe(caret[caret.length - 1]);
                continue;
            }

            const back = moveCursor(snapshot, forward.position as DocumentPosition, 'backward', null);
            expect(back.status).toBe(SELECTION_STATUS.ok);
            expect((back.position as DocumentPosition).offset).toBe(offset);
        }
    });
});

describe('normalization and caret detection above offset nine', () => {
    const occurrences: AuthoredInline[] = [
        { text: 'aaaaaaaaaa', inline: null, marks: null },
        { text: 'bb\u0301\u0301cccccc', inline: null, marks: null },
    ];
    const snapshot = own(paragraphJson('p1', occurrences));
    const container = address(snapshot, 'p1');
    const entry = entryOf(snapshot, 'p1');
    const expected = expectedCarets(occurrences);

    /** The first offset that sits inside a multi-code-point cluster rather than on a caret. */
    function interiorOffset(): number {
        for (let offset = 1; offset < expected[expected.length - 1]; offset += 1) {
            if (expected.indexOf(offset) === -1) {
                return offset;
            }
        }

        throw new Error('the paragraph must contain an interior cluster');
    }

    test('caret detection above nine agrees with the oracle', () => {
        for (const offset of [9, 10, 11, 12, 13, 14, 15, 16, 17]) {
            expect(caretAt(entry, offset)).toBe(expected.indexOf(offset) >= 0);
        }
    });

    test('an interior cluster offset above nine snaps deterministically', () => {
        const interior = interiorOffset();
        expect(expected.indexOf(interior)).toBe(-1);

        const up = normalizePosition(snapshot, { container, offset: interior, affinity: 'downstream' }, { direction: 'upstream' });
        const down = normalizePosition(snapshot, { container, offset: interior, affinity: 'downstream' }, { direction: 'downstream' });
        expect(up.status).toBe(SELECTION_STATUS.ok);
        expect(down.status).toBe(SELECTION_STATUS.ok);
        expect(up.alreadyCaret).toBe(false);
        expect(down.alreadyCaret).toBe(false);
        expect((up.position as DocumentPosition).offset).toBeLessThan(interior);
        expect((down.position as DocumentPosition).offset).toBeGreaterThan(interior);
        expect(expected.indexOf((up.position as DocumentPosition).offset)).toBeGreaterThan(-1);
        expect(expected.indexOf((down.position as DocumentPosition).offset)).toBeGreaterThan(-1);
    });

    test('a caret above nine is reported as already a caret', () => {
        const caretOffset = expected[expected.length - 2];
        const already = normalizePosition(snapshot, { container, offset: caretOffset, affinity: 'downstream' }, null);
        expect(already.status).toBe(SELECTION_STATUS.ok);
        expect(already.alreadyCaret).toBe(true);
        expect((already.position as DocumentPosition).offset).toBe(caretOffset);
    });

    test('creation never normalizes silently above nine either', () => {
        const interior = interiorOffset();
        const created = createPosition(snapshot, { container, offset: interior, affinity: 'downstream' });
        expect(created.status).toBe(SELECTION_STATUS.ok);
        expect((created.position as DocumentPosition).offset).toBe(interior);
        const moved = moveCursor(snapshot, { container, offset: interior, affinity: 'downstream' }, 'forward', null);
        expect(moved.status).toBe(SELECTION_STATUS.refused);
        expect(moved.diagnostics.some((finding) => finding.code === 'selection.cursorNotCaret')).toBe(true);
    });
});
