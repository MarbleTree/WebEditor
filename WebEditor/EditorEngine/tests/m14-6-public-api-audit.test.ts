// WE-M1.4.6 (WP1): the public API consolidation audit.
//
// This suite audits the shipped surface against the accepted contracts (ENGINE_API.md, ADR-011,
// WE-M1.4-TransactionContract.md, WE-M1.4-PositionMappingContract.md). Every expectation is written as an
// inventory or a named contract field rather than read back out of the implementation: the export lists are
// literal, the result contracts name the fields the contract requires, and the mapping cases name the snapshot
// identities and coordinates the contract promises. The audit is symmetric — it fails if the surface is missing
// something the contract requires and if it offers anything the contract did not authorize.
import { describe, test, expect } from 'vitest';

import * as engineSurface from '../src/index';
import * as transactionSurface from '../src/transactions/index';
import * as historySurface from '../src/history/index';
import { loadDocument, createSnapshot, findById, resolveAddress } from '../src/api';
import { applyTransaction, isOwnedMapping, mapPosition, mapSelection } from '../src/transactions/index';
import { isOwnedSnapshot } from '../src/snapshot/snapshot';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { TransactionResult, TransactionMapping, MappingStepRecord } from '../src/transactions/types';

const head = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],';

function wrap(blocks: string): string {
    return head + '"sections":[{"id":"s1","blocks":[' + blocks + ']}]}';
}

// Two adjacent paragraphs, enough for every contract case that does not need a neighbour chain.
const pairSource = wrap(
    '{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]},' +
    '{"id":"p2","type":"paragraph","content":[{"text":"ghij"}]}',
);

// Four adjacent paragraphs, so a split and a merge can both act on supported neighbours.
const chainSource = wrap(
    '{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]},' +
    '{"id":"p2","type":"paragraph","content":[{"text":"ghij"}]},' +
    '{"id":"p3","type":"paragraph","content":[{"text":"kl"}]},' +
    '{"id":"p4","type":"paragraph","content":[{"text":"mn"}]}',
);

function own(source: string): Snapshot {
    const loaded = loadDocument(source, null);

    if (!loaded.accepted) {
        throw new Error('the fixture must load: ' + JSON.stringify(loaded.diagnostics));
    }

    const made = createSnapshot(loaded.document as never, null);

    if (!made.ok || made.snapshot === null) {
        throw new Error('the model must be accepted as a snapshot: ' + JSON.stringify(made.diagnostics));
    }

    return made.snapshot;
}

// A snapshot built under a deliberately tight node allowance, used by the inheritance cases.
function ownWithNodes(source: string, maxNodes: number): Snapshot | null {
    const loaded = loadDocument(source, null);

    if (!loaded.accepted) {
        throw new Error('the fixture must load: ' + JSON.stringify(loaded.diagnostics));
    }

    const made = createSnapshot(loaded.document as never, { limits: { maxNodes } } as never);

    return made.ok ? made.snapshot : null;
}

function addressIn(snapshot: Snapshot, id: string): SnapshotAddress {
    const found = findById(snapshot, id, null);

    if (found.status !== 'found' || found.address === null) {
        throw new Error('the block ' + id + ' must resolve: ' + found.status);
    }

    return found.address;
}

function insertText(container: SnapshotAddress, offset: number, text: string): Record<string, unknown> {
    return { kind: 'insertText', container, offset, affinity: 'downstream', text };
}

function splitBlock(container: SnapshotAddress, offset: number, newId: string): Record<string, unknown> {
    return { kind: 'splitBlock', container, offset, affinity: 'downstream', newId };
}

function mergeBlocks(first: SnapshotAddress, second: SnapshotAddress): Record<string, unknown> {
    return { kind: 'mergeBlocks', first, second };
}

function deleteSelection(container: SnapshotAddress, first: number, second: number): Record<string, unknown> {
    return {
        kind: 'deleteSelection',
        selection: {
            anchor: { container, offset: first, affinity: 'downstream' },
            focus: { container, offset: second, affinity: 'downstream' },
        },
    };
}

function rangeSelection(container: SnapshotAddress, first: number, second: number): Record<string, unknown> {
    return {
        anchor: { container, offset: first, affinity: 'downstream' },
        focus: { container, offset: second, affinity: 'downstream' },
    };
}

function codes(result: TransactionResult): string[] {
    return result.diagnostics.map((finding) => finding.code);
}

function published(result: TransactionResult): Snapshot {
    if (result.snapshot === null) {
        throw new Error('a committed outcome must publish a snapshot');
    }

    return result.snapshot;
}

function mappingOf(result: TransactionResult): TransactionMapping {
    if (result.mapping === null) {
        throw new Error('a committed outcome must publish a mapping');
    }

    return result.mapping;
}

function stepsOf(result: TransactionResult): MappingStepRecord[] {
    return mappingOf(result).steps;
}

function canonicalOf(snapshot: Snapshot): string {
    const printed = snapshot.canonicalText();

    if (!printed.ok) {
        throw new Error('the snapshot must print canonically: ' + JSON.stringify(printed.diagnostics));
    }

    return printed.text;
}

// --------------------------------------------------------------------------- 1. the exported surface

describe('WP1: the exported surface is exactly the accepted surface', () => {
    test('the engine entry point exports exactly the accepted names', () => {
        expect(Object.keys(engineSurface).sort()).toEqual([
            'INTEROP_LAYER',
            'LAYERS',
            'applyTransaction',
            'collapseSelection',
            'comparePositions',
            'createHistory',
            'createPosition',
            'createSelection',
            'createSnapshot',
            'disposeRoot',
            'engineBuild',
            'engineId',
            'engineVersion',
            'evaluateGrouping',
            'findById',
            'findRegistryEntry',
            'getAncestors',
            'getChildAddresses',
            'getParent',
            'getSelectionRange',
            'getSiblingAddresses',
            'isOwnedHistory',
            'isOwnedMapping',
            'isOwnedSnapshot',
            'loadDocument',
            'mapPosition',
            'mapSelection',
            'moveCursor',
            'normalizeGroupingPolicy',
            'normalizePosition',
            'ping',
            'registerRoot',
            'registeredRootCount',
            'resolveAddress',
            'resolvePosition',
            'resolveReferences',
            'selectRange',
            'serializeDocument',
            'snapshotAddress',
            'validateDocument',
            'walk',
        ]);
    });

    test('the transaction layer exports exactly the four entry points and its layer record', () => {
        expect(Object.keys(transactionSurface).sort()).toEqual([
            'TRANSACTIONS_LAYER',
            'applyTransaction',
            'isOwnedMapping',
            'mapPosition',
            'mapSelection',
        ]);
    });

    test('no transaction internal is reachable from either surface', () => {
        const internals = [
            'createWorkingView',
            'countShapeNodes',
            'compareStructuralPaths',
            'walkStructure',
            'protectedMutationRun',
            'normalizeTransactionSettings',
            'transactionLimitsOf',
            'captureFields',
            'normalizeCommand',
            'publishMapping',
            'createIdentityMapping',
            'StageReplay',
        ];

        for (const internal of internals) {
            expect(transactionSurface).not.toHaveProperty(internal);
            expect(engineSurface).not.toHaveProperty(internal);
        }
    });

    test('the layer inventory marks the transaction layer deferred and the built layers implemented', () => {
        const inventory = (engineSurface.LAYERS as Array<{ layer: string; status: string }>).map((layer) => layer.layer + ':' + layer.status);
        expect(inventory).toEqual([
            'interop:implemented',
            'model:implemented',
            'serialization:implemented',
            'validation:implemented',
            'identity:implemented',
            'selection:implemented',
            'transactions:deferred',
            'history:deferred',
            'rendering:deferred',
            'layout:deferred',
        ]);
    });

    test('the transaction layer record carries exactly the fields the layer inventory defines', () => {
        const layer = transactionSurface.TRANSACTIONS_LAYER as Record<string, unknown>;
        expect(Object.keys(layer).sort()).toEqual(['layer', 'milestone', 'note', 'status']);
        expect(layer.layer).toBe('transactions');
        expect(layer.status).toBe('deferred');
        expect(layer.milestone).toBe('WE-M1.4');
        expect((layer.note as string).length).toBeGreaterThan(0);
    });

    test('the history layer record carries exactly the fields the layer inventory defines', () => {
        const layer = historySurface.HISTORY_LAYER as Record<string, unknown>;
        expect(Object.keys(layer).sort()).toEqual(['layer', 'milestone', 'note', 'status']);
        expect(layer.layer).toBe('history');
        expect(layer.milestone).toBe('WE-M1.5');
        // The layer stays marked deferred while browser session integration and inverse transactions remain
        // unauthorized, exactly as the transaction layer record stayed marked deferred for its own reasons.
        expect(layer.status).toBe('deferred');
        expect((layer.note as string).length).toBeGreaterThan(0);
    });

    test('the history layer exports exactly its layer record and the owned-instance entry points', () => {
        expect(Object.keys(historySurface).sort()).toEqual([
            'HISTORY_LAYER',
            'createHistory',
            'evaluateGrouping',
            'isOwnedHistory',
            'normalizeGroupingPolicy',
        ]);
    });

    test('no history internal is reachable from any surface', () => {
        const internals = [
            'OwnedHistory',
            'captureTransaction',
            'retireOldestUndoGroup',
            'sever',
            'adopt',
            'acquire',
            'release',
            'measure',
            'fits',
            'validateSelection',
            'nextHistoryToken',
            'OWNED_HISTORIES',
        ];

        for (const internal of internals) {
            expect(historySurface).not.toHaveProperty(internal);
            expect(engineSurface).not.toHaveProperty(internal);
        }
    });

    test('the surface offers no capability the milestone did not authorize', () => {
        // WE-M1.5-A authorizes history, undo and redo at engine level, so those names are no longer forbidden.
        // What stays forbidden is the vocabulary for work the milestone did not authorize at all.
        const forbidden = /inverse|collab|repair|typing|diff|patch|transform|revert/i;

        for (const name of Object.keys(engineSurface)) {
            expect(name.search(forbidden)).toBe(-1);
        }

        for (const name of Object.keys(transactionSurface)) {
            expect(name.search(forbidden)).toBe(-1);
        }

        for (const name of Object.keys(historySurface)) {
            expect(name.search(forbidden)).toBe(-1);
        }
    });
});

// --------------------------------------------------------------------------- 2. the command vocabulary boundary

describe('WP1: the seven authorized kinds are the whole command vocabulary', () => {
    const snapshot = own(pairSource);
    const p1 = addressIn(snapshot, 'p1');
    const p2 = addressIn(snapshot, 'p2');

    const authorized: Array<[string, Record<string, unknown>]> = [
        ['insertText', insertText(p1, 0, 'x')],
        ['deleteSelection', deleteSelection(p1, 0, 1)],
        ['replaceSelection', { kind: 'replaceSelection', selection: rangeSelection(p1, 0, 1), text: 'x' }],
        ['splitBlock', splitBlock(p1, 1, 'pT')],
        ['mergeBlocks', mergeBlocks(p1, p2)],
        ['setMarks', { kind: 'setMarks', selection: rangeSelection(p1, 0, 1), marks: [{ type: 'bold' }] }],
        ['clearMarks', { kind: 'clearMarks', selection: rangeSelection(p1, 0, 1), marks: [{ type: 'bold' }] }],
    ];

    test.each(authorized)('the authorized kind %s passes the vocabulary proof', (kind, command) => {
        const result = applyTransaction(snapshot, [command], {});
        expect(codes(result)).not.toContain('transaction.commandKindUnknown');
    });

    const unauthorized = ['undo', 'redo', 'deleteText', 'insertBlock', 'setRange', 'splitSelection', 'replaceAll', 'transformText'];

    test.each(unauthorized)('the unauthorized kind %s is refused before anything runs', (kind) => {
        const result = applyTransaction(snapshot, [{ kind, container: p1, offset: 0 }], {});
        expect(result.status).toBe('invalid');
        expect(codes(result)).toContain('transaction.commandKindUnknown');
        expect(result.snapshot).toBeNull();
        expect(result.mapping).toBeNull();
        expect(result.commandsApplied).toBe(0);
    });

    test('a field outside the command vocabulary is refused rather than tolerated', () => {
        const result = applyTransaction(snapshot, [{ ...insertText(p1, 0, 'x'), style: 'loud' }], {});
        expect(result.status).toBe('invalid');
        expect(codes(result)).toContain('transaction.commandInvalid');
        expect(result.snapshot).toBeNull();
    });
});

// --------------------------------------------------------------------------- 3. option normalization and ownership

describe('WP1: transaction options are proved, owned and never widened', () => {
    const snapshot = own(pairSource);
    const p1 = addressIn(snapshot, 'p1');

    test('the caller option record is neither mutated nor retained behind the outcome', () => {
        const options = { limits: { maxResultNodes: 4096 } };
        const before = JSON.stringify(options);
        const first = applyTransaction(snapshot, [insertText(p1, 0, 'x')], options);
        expect(JSON.stringify(options)).toBe(before);
        expect(first.status).toBe('applied');
        expect(canonicalOf(published(first))).toContain('"text":"xabcdef"');

        // Mutating the caller's record afterwards cannot reach into the outcome already returned, and a later
        // call reads the record as it stands now rather than as a value captured once.
        options.limits.maxResultNodes = 1;
        expect(first.status).toBe('applied');
        expect(canonicalOf(published(first))).toContain('"text":"xabcdef"');

        const second = applyTransaction(snapshot, [insertText(p1, 0, 'x')], options);
        expect(second.status).toBe('refused');
        expect(second.snapshot).toBeNull();
        expect(second.diagnostics.length).toBeGreaterThan(0);
    });

    test('an option field outside the accepted set is refused, not ignored', () => {
        const result = applyTransaction(snapshot, [insertText(p1, 0, 'x')], { nonsense: true });
        expect(result.status).toBe('invalid');
        expect(codes(result)).toContain('settings.invalid');
        expect(result.snapshot).toBeNull();
    });

    test('a malformed allowance record is refused rather than defaulted', () => {
        const result = applyTransaction(snapshot, [insertText(p1, 0, 'x')], { limits: 'wide' });
        expect(result.status).toBe('invalid');
        expect(codes(result)).toContain('validation.settingsInvalid');
        expect(result.snapshot).toBeNull();
    });

    test('a supplied allowance narrows the snapshot allowance and cannot widen it', () => {
        // The chain fixture stands at exactly 11 nodes, so a split that adds two more is accepted under the
        // default allowance and refused under a snapshot allowance of 11.
        const loose = own(chainSource);
        const accepted = applyTransaction(loose, [splitBlock(addressIn(loose, 'p1'), 2, 'pT')], {});
        expect(accepted.status).toBe('applied');

        const narrowed = applyTransaction(loose, [splitBlock(addressIn(loose, 'p1'), 2, 'pT')], { limits: { maxResultNodes: 4 } });
        expect(narrowed.status).toBe('refused');
        expect(narrowed.snapshot).toBeNull();

        const tight = ownWithNodes(chainSource, 11);
        expect(tight).not.toBeNull();
        const target = addressIn(tight as Snapshot, 'p1');

        const inherited = applyTransaction(tight as Snapshot, [splitBlock(target, 2, 'pT')], {});
        const widened = applyTransaction(tight as Snapshot, [splitBlock(target, 2, 'pT')], { limits: { maxResultNodes: 100000, maxWorkingCopyNodes: 100000 } });

        expect(inherited.status).toBe('refused');
        expect(widened.status).toBe(inherited.status);
        expect(widened.snapshot).toBeNull();
        expect(widened.mapping).toBeNull();
    });

    test('the diagnostic allowance is narrowed by an option but never widened', () => {
        const narrowed = applyTransaction(snapshot, [insertText(p1, 0, 'x')], { maxDiagnostics: 1 });
        expect(narrowed.status).toBe('applied');
        const refused = applyTransaction(snapshot, [insertText(p1, 0, 'x')], { maxDiagnostics: 0 });
        expect(refused.status).toBe('invalid');
        expect(codes(refused)).toContain('validation.settingsInvalid');
    });
});

// --------------------------------------------------------------------------- 4. the three result contracts

describe('WP1: applied, no-change and refusal answer the accepted result contracts', () => {
    const snapshot = own(pairSource);
    const p1 = addressIn(snapshot, 'p1');
    const p2 = addressIn(snapshot, 'p2');

    test('an applied transaction publishes a snapshot, a mapping and the applied count', () => {
        const result = applyTransaction(snapshot, [insertText(p1, 0, 'x')], {});
        expect(result.status).toBe('applied');
        expect(result.snapshot).not.toBeNull();
        expect(result.mapping).not.toBeNull();
        expect(result.commandsApplied).toBe(1);
        expect(result.diagnostics).toHaveLength(0);
        expect(result.truncated).toBe(false);
    });

    test('an empty command list is a committed no-change that keeps the origin snapshot identity', () => {
        const result = applyTransaction(snapshot, [], {});
        expect(result.status).toBe('no-change');
        expect(result.snapshot).toBe(snapshot);
        expect(result.mapping).not.toBeNull();
        expect(mappingOf(result).steps).toHaveLength(0);
        expect(result.commandsApplied).toBe(0);
    });

    test('a provably empty text edit is a committed no-change decided before any copy', () => {
        const result = applyTransaction(snapshot, [insertText(p1, 0, '')], {});
        expect(result.status).toBe('no-change');
        expect(result.snapshot).toBe(snapshot);
        expect(result.commandsApplied).toBe(0);
    });

    test('a semantic refusal publishes nothing and names the code that refused it', () => {
        const result = applyTransaction(snapshot, [mergeBlocks(p1, p1)], {});
        expect(result.status).toBe('refused');
        expect(result.snapshot).toBeNull();
        expect(result.mapping).toBeNull();
        expect(result.commandsApplied).toBe(0);
        expect(codes(result)).toContain('selection.selectionInvalid');
    });

    test('a validation fault answers invalid, not refused, and still publishes nothing', () => {
        const result = applyTransaction(snapshot, [{ kind: 'nonsense' }], {});
        expect(result.status).toBe('invalid');
        expect(result.snapshot).toBeNull();
        expect(result.mapping).toBeNull();
        expect(result.commandsApplied).toBe(0);
    });

    test('an unproven snapshot is refused before any of its content is read', () => {
        const result = applyTransaction(JSON.parse(JSON.stringify(pairSource)), [], {});
        expect(result.status).toBe('invalid');
        expect(codes(result)).toContain('validation.snapshotUnowned');
    });
});

// --------------------------------------------------------------------------- 5. snapshot and mapping ownership

describe('WP1: snapshots and mappings are owned records and cannot be replayed as data', () => {
    const snapshot = own(pairSource);
    const p1 = addressIn(snapshot, 'p1');
    const result = applyTransaction(snapshot, [insertText(p1, 0, 'x')], {});
    const position = { container: p1, offset: 1, affinity: 'downstream' };

    test('the origin and the published result are both owned snapshots', () => {
        expect(isOwnedSnapshot(snapshot)).toBe(true);
        expect(isOwnedSnapshot(published(result))).toBe(true);
    });

    test('a JSON round-trip of a published snapshot is not owned and cannot run a transaction', () => {
        const copy = JSON.parse(JSON.stringify(published(result)));
        expect(isOwnedSnapshot(copy)).toBe(false);
        const replay = applyTransaction(copy, [insertText(p1, 0, 'y')], {});
        expect(replay.status).toBe('invalid');
        expect(codes(replay)).toContain('validation.snapshotUnowned');
    });

    test('a published mapping is owned; a JSON round-trip of it is not', () => {
        expect(isOwnedMapping(mappingOf(result))).toBe(true);
        const copy = JSON.parse(JSON.stringify(mappingOf(result)));
        expect(isOwnedMapping(copy)).toBe(false);
        const mapped = mapPosition(copy, position, {});
        expect(mapped.status).toBe('invalid');
        expect(mapped.diagnostics[0].code).toBe('transaction.mappingInvalid');
        expect(mapped.position).toBeNull();
    });

    test('a hand-written mapping record is refused', () => {
        const fabricated = { kind: 'transaction-mapping', steps: [], addressCorrections: [] };
        const mapped = mapPosition(fabricated, position, {});
        expect(mapped.status).toBe('invalid');
        expect(mapped.diagnostics[0].code).toBe('transaction.mappingInvalid');
    });

    test('a position from another snapshot is refused rather than rebased', () => {
        const other = own(pairSource);
        const mapped = mapPosition(mappingOf(result), { container: addressIn(other, 'p1'), offset: 1, affinity: 'downstream' }, {});
        expect(mapped.status).toBe('snapshot-mismatch');
        expect(mapped.diagnostics[0].code).toBe('transaction.addressForeign');
        expect(mapped.position).toBeNull();
    });

    test('a mapping option outside the accepted set is refused', () => {
        const mapped = mapPosition(mappingOf(result), position, { nonsense: 1 });
        expect(mapped.status).toBe('invalid');
        expect(mapped.diagnostics[0].code).toBe('settings.invalid');
    });

    test('an unsupported affinity override is refused rather than ignored', () => {
        const mapped = mapPosition(mappingOf(result), position, { affinity: 'sideways' });
        expect(mapped.status).toBe('invalid');
        expect(mapped.diagnostics[0].code).toBe('selection.affinityInvalid');
    });

    test('an offset past the container is refused by the selection contract', () => {
        const mapped = mapPosition(mappingOf(result), { container: p1, offset: 99, affinity: 'downstream' }, {});
        expect(mapped.status).toBe('invalid');
        expect(mapped.diagnostics[0].code).toBe('selection.offsetInvalid');
    });

    test('the selection mapping entry point answers the accepted record', () => {
        const selection = rangeSelection(p1, 0, 2);
        const mapped = mapSelection(mappingOf(result), selection, {});
        expect(mapped.status).toBe('ok');
        expect(typeof mapped.direction).toBe('string');
        expect(typeof mapped.collapsed).toBe('boolean');
        expect(typeof mapped.anchorChanged).toBe('boolean');
        expect(typeof mapped.focusChanged).toBe('boolean');
        expect(mapped.selection).not.toBeNull();

        const badOptions = mapSelection(mappingOf(result), selection, { nonsense: 1 });
        expect(badOptions.status).toBe('invalid');
    });
});

// --------------------------------------------------------------------------- 6. mapping-step container qualification

describe('WP1: published steps qualify containers by the snapshot that actually names them', () => {
    const snapshot = own(chainSource);

    test('a step acting on an origin occurrence carries an origin-qualified container', () => {
        const result = applyTransaction(snapshot, [insertText(addressIn(snapshot, 'p1'), 1, 'x')], {});
        const step = stepsOf(result)[0];
        expect(step.kind).toBe('insert');
        expect((step.container as SnapshotAddress).snapshotId).toBe(snapshot.identity);
        expect(step.targetContainer).toBeNull();
    });

    test('a split names its created tail by the result snapshot while it survives', () => {
        const result = applyTransaction(snapshot, [splitBlock(addressIn(snapshot, 'p1'), 2, 'pT')], {});
        const step = stepsOf(result)[0];
        expect(step.kind).toBe('split');
        expect((step.container as SnapshotAddress).snapshotId).toBe(snapshot.identity);
        expect(step.targetContainer).not.toBeNull();
        expect((step.targetContainer as SnapshotAddress).snapshotId).toBe(published(result).identity);
    });

    test('a later command that addresses a shifted sibling still names the occurrence, not the position', () => {
        // The split puts created content at p2's former structural position. The second command's origin address
        // names the occurrence p2, so the ledger follows it and the insert lands in p2 itself rather than in the
        // created tail that now stands at that position. The container is therefore still origin-qualified.
        const result = applyTransaction(snapshot, [
            splitBlock(addressIn(snapshot, 'p1'), 2, 'pT'),
            insertText(addressIn(snapshot, 'p2'), 0, 'Z'),
        ], {});
        expect(result.status).toBe('applied');
        const second = stepsOf(result)[1];
        expect(second.kind).toBe('insert');
        expect((second.container as SnapshotAddress).snapshotId).toBe(snapshot.identity);
        const text = canonicalOf(published(result));
        expect(text).toContain('{"id":"pT","type":"paragraph","content":[{"type":"text","text":"cdef"}]}');
        expect(text).toContain('{"id":"p2","type":"paragraph","content":[{"type":"text","text":"Zghij"}]}');
    });

    test('a step acting on the survivor of a merge stays origin-qualified', () => {
        const result = applyTransaction(snapshot, [
            mergeBlocks(addressIn(snapshot, 'p3'), addressIn(snapshot, 'p4')),
            insertText(addressIn(snapshot, 'p4'), 1, 'Z'),
        ], {});
        expect(result.status).toBe('applied');
        const second = stepsOf(result)[1];
        expect((second.container as SnapshotAddress).snapshotId).toBe(snapshot.identity);
    });

    test('a merge names the container it retired by the origin snapshot', () => {
        const result = applyTransaction(snapshot, [mergeBlocks(addressIn(snapshot, 'p3'), addressIn(snapshot, 'p4'))], {});
        const step = stepsOf(result)[0];
        expect(step.kind).toBe('merge');
        expect(step.targetContainer).not.toBeNull();
        expect((step.targetContainer as SnapshotAddress).snapshotId).toBe(snapshot.identity);
    });

    test('no published address is fabricated: every address resolves in the snapshot that names it', () => {
        const result = applyTransaction(snapshot, [
            splitBlock(addressIn(snapshot, 'p1'), 2, 'pT'),
            insertText(addressIn(snapshot, 'p2'), 0, 'Z'),
            mergeBlocks(addressIn(snapshot, 'p3'), addressIn(snapshot, 'p4')),
        ], {});
        expect(result.status).toBe('applied');
        const outcome = published(result);
        const addresses: SnapshotAddress[] = [];

        for (const step of stepsOf(result)) {
            if (step.container !== null) addresses.push(step.container);
            if (step.targetContainer !== null) addresses.push(step.targetContainer);
        }

        for (const correction of mappingOf(result).addressCorrections) {
            addresses.push(correction.origin, correction.result);
        }

        expect(addresses.length).toBeGreaterThan(0);
        for (const address of addresses) {
            const owner = address.snapshotId === snapshot.identity ? snapshot : outcome;
            expect(owner.identity).toBe(address.snapshotId);
            expect(resolveAddress(owner, address, null).status).toBe('found');
        }
    });

    test('created content is named only as a split target, never as a step container', () => {
        // No supported command can address content this transaction created, so every step container is a name
        // the origin snapshot holds; the only address the result snapshot owns is the tail a split published.
        const result = applyTransaction(snapshot, [
            splitBlock(addressIn(snapshot, 'p1'), 2, 'pT'),
            insertText(addressIn(snapshot, 'p2'), 0, 'Z'),
            mergeBlocks(addressIn(snapshot, 'p3'), addressIn(snapshot, 'p4')),
        ], {});
        const outcome = published(result);
        const steps = stepsOf(result);
        expect(steps.map((step) => step.kind)).toEqual(['split', 'insert', 'merge']);

        for (const step of steps) {
            expect((step.container as SnapshotAddress).snapshotId).toBe(snapshot.identity);
        }

        const resultQualified = steps
            .filter((step) => step.targetContainer !== null)
            .filter((step) => (step.targetContainer as SnapshotAddress).snapshotId === outcome.identity);
        expect(resultQualified).toHaveLength(1);
        expect(resultQualified[0].kind).toBe('split');
    });

    test('a command cannot name a container this transaction created, so no step retires one', () => {
        const result = applyTransaction(snapshot, [
            splitBlock(addressIn(snapshot, 'p1'), 2, 'pT'),
            mergeBlocks(addressIn(snapshot, 'p1'), addressIn(snapshot, 'p2')),
        ], {});
        expect(result.status).toBe('refused');
        expect(codes(result)).toContain('selection.selectionInvalid');
        expect(result.snapshot).toBeNull();
    });
});

// --------------------------------------------------------------------------- 7. execution-stage offsets

describe('WP1: steps record the offsets of the stage in which the change actually ran', () => {
    const snapshot = own(pairSource);
    const p1 = addressIn(snapshot, 'p1');

    test('a later command records the stage offset, not the caller offset', () => {
        const result = applyTransaction(snapshot, [
            insertText(p1, 0, 'XY'),
            deleteSelection(p1, 2, 3),
        ], {});
        expect(result.status).toBe('applied');
        const [insert, del] = stepsOf(result);
        expect(insert.kind).toBe('insert');
        expect([insert.startOffset, insert.endOffset, insert.removedLength, insert.insertedLength]).toEqual([0, 0, 0, 2]);
        expect(del.kind).toBe('delete');
        expect([del.startOffset, del.endOffset, del.removedLength, del.insertedLength]).toEqual([4, 5, 1, 0]);
    });

    test('the steps are published in the order the commands executed', () => {
        const result = applyTransaction(snapshot, [
            insertText(p1, 0, 'X'),
            insertText(p1, 0, 'Y'),
            insertText(p1, 0, 'Z'),
        ], {});
        expect(stepsOf(result).map((step) => step.kind)).toEqual(['insert', 'insert', 'insert']);
        // Each caller offset is resolved through the stages that already ran, so the three inserts land in the
        // order they were written and each step records the offset its own change actually used.
        expect(stepsOf(result).map((step) => step.startOffset)).toEqual([0, 1, 2]);
        expect(canonicalOf(published(result))).toContain('XYZabcdef');
    });
});

// --------------------------------------------------------------------------- 8. deterministic canonical output

describe('WP1: canonical output is deterministic', () => {
    const snapshot = own(pairSource);
    const p1 = addressIn(snapshot, 'p1');

    test('serializing one published snapshot twice answers the same text', () => {
        const result = applyTransaction(snapshot, [
            insertText(p1, 0, 'x'),
            { kind: 'setMarks', selection: rangeSelection(p1, 0, 2), marks: [{ type: 'bold' }] },
        ], {});
        expect(canonicalOf(published(result))).toBe(canonicalOf(published(result)));
    });

    test('the same transaction run twice answers the same canonical text', () => {
        const commands = [splitBlock(p1, 2, 'pT'), insertText(p1, 0, 'x')];
        const first = applyTransaction(snapshot, commands, {});
        const second = applyTransaction(snapshot, commands, {});
        expect(canonicalOf(published(second))).toBe(canonicalOf(published(first)));
    });
});

// --------------------------------------------------------------------------- 9. mapping immutability

describe('WP1: the published mapping is deeply frozen', () => {
    const snapshot = own(chainSource);
    const result = applyTransaction(snapshot, [
        insertText(addressIn(snapshot, 'p1'), 0, 'x'),
        splitBlock(addressIn(snapshot, 'p1'), 2, 'pT'),
    ], {});
    const mapping = mappingOf(result);

    test('the mapping record and its lists are frozen', () => {
        expect(Object.isFrozen(mapping)).toBe(true);
        expect(Object.isFrozen(mapping.steps)).toBe(true);
        expect(Object.isFrozen(mapping.addressCorrections)).toBe(true);
    });

    test('every step, address and path inside the mapping is frozen', () => {
        expect(mapping.steps.length).toBeGreaterThan(0);
        expect(mapping.addressCorrections.length).toBeGreaterThan(0);

        for (const step of mapping.steps) {
            expect(Object.isFrozen(step)).toBe(true);
            for (const address of [step.container, step.targetContainer]) {
                if (address === null) continue;
                expect(Object.isFrozen(address)).toBe(true);
                expect(Object.isFrozen(address.path)).toBe(true);
                for (const pathStep of address.path) {
                    expect(Object.isFrozen(pathStep)).toBe(true);
                }
            }
        }

        for (const correction of mapping.addressCorrections) {
            expect(Object.isFrozen(correction)).toBe(true);
            expect(Object.isFrozen(correction.origin)).toBe(true);
            expect(Object.isFrozen(correction.result)).toBe(true);
            expect(Object.isFrozen(correction.origin.path)).toBe(true);
            expect(Object.isFrozen(correction.result.path)).toBe(true);
        }
    });

    test('the mapping binds the two snapshots it actually relates', () => {
        expect(mapping.kind).toBe('transaction-mapping');
        expect(mapping.originSnapshotId).toBe(snapshot.identity);
        expect(mapping.resultSnapshotId).toBe(published(result).identity);
        expect(typeof mapping.identity).toBe('string');
        expect(mapping.identity.length).toBeGreaterThan(0);
    });
});
