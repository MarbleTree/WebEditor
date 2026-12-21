// WE-M1.3 (WE-M1.3.5): positions and selections never touch canonical serialization.
//
// The logical editing layer is read-only. Every accepted fixture must still round-trip byte-stably
// after any number of position, cursor and selection queries, and the model a snapshot was built from
// must stay valid. This is the regression that would catch a derived value leaking into the document.
import { describe, test, expect } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { loadDocument, createSnapshot, findById, resolvePosition, moveCursor, normalizePosition, createSelection, getSelectionRange, collapseSelection, selectRange, comparePositions, createPosition, serializeDocument, validateDocument } from '../src/api';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { SELECTION_STATUS, DocumentPosition, DocumentSelection } from '../src/selection/types';

function fixtureDir(): string {
    let dir = process.cwd();

    for (let step = 0; step < 8; step += 1) {
        const candidate = join(dir, 'fixtures', 'upstream', 'djson-v2-m2');

        if (existsSync(candidate)) {
            return candidate;
        }

        dir = dirname(dir);
    }

    throw new Error('the fixture corpus is not present');
}

const ACCEPTED = readdirSync(fixtureDir())
    .filter((name) => name.startsWith('accept-') && name.endsWith('.json'))
    .sort();

function firstParagraph(snapshot: Snapshot): SnapshotAddress | null {
    const walked = snapshot.walk(null);

    for (const node of walked.nodes) {
        if (node.kind !== 'block') {
            continue;
        }

        const made = createPosition(snapshot, { container: node.address, offset: 0, affinity: 'downstream' });

        if (made.status === SELECTION_STATUS.ok) {
            return (made.position as DocumentPosition).container;
        }
    }

    return null;
}

describe('canonical serialization survives the whole logical layer', () => {
    for (const name of ACCEPTED) {
        test(name + ' keeps its canonical bytes', () => {
            const text = readFileSync(join(fixtureDir(), name), 'utf8');
            const loaded = loadDocument(text, null);
            const model = loaded.document as DocumentModel;
            const made = createSnapshot(model, null);

            if (!made.ok || made.snapshot === null) {
                throw new Error('an accepted fixture must produce a snapshot: ' + name);
            }

            const snapshot = made.snapshot;
            const before = serializeDocument(model, null);
            expect(before.ok).toBe(true);

            const container = firstParagraph(snapshot);

            if (container === null) {
                expect(serializeDocument(model, null).text).toBe(before.text);
                return;
            }

            const length = (resolvePosition(snapshot, { container, offset: 0, affinity: 'downstream' }).context as unknown as Record<string, unknown>).container as unknown as Record<string, unknown>;
            const logicalLength = length.logicalLength as number;

            for (let offset = 0; offset <= logicalLength; offset += 1) {
                for (const affinity of ['upstream', 'downstream']) {
                    resolvePosition(snapshot, { container, offset, affinity });
                    normalizePosition(snapshot, { container, offset, affinity }, null);
                    moveCursor(snapshot, { container, offset, affinity }, 'forward', null);
                }
            }

            const sameContainer = createSelection(snapshot, { container, offset: 0, affinity: 'downstream' }, { container, offset: logicalLength, affinity: 'upstream' });
            expect(sameContainer.status).toBe(SELECTION_STATUS.ok);
            getSelectionRange(snapshot, sameContainer.selection as DocumentSelection);
            collapseSelection(snapshot, sameContainer.selection as DocumentSelection, 'orderedStart', null);
            selectRange(snapshot, sameContainer.selection as DocumentSelection, null);
            comparePositions(snapshot, { container, offset: 0, affinity: 'downstream' }, { container, offset: logicalLength, affinity: 'upstream' });

            const after = serializeDocument(model, null);
            expect(after.ok).toBe(true);
            expect(after.text).toBe(before.text);
            expect(validateDocument(model, null).valid).toBe(true);
        });
    }
});

describe('the accepted fixture count is the pinned one', () => {
    // Amendment A4 adds four accepted color/highlight fixtures to the corpus, taking the accepted count from 19 to
    // 23. The authority is the re-pinned upstream manifest at the accepted DocumentPlatform revision.
    test('twenty-three accepted fixtures are present', () => {
        expect(ACCEPTED.length).toBe(23);
    });
});
