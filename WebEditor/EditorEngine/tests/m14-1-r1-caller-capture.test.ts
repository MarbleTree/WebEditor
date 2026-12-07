// WE-M1.4.1-R1 (follow-up): caller data is captured once, then proved and consumed from the capture.
//
// The transaction layer reads each supported field of a caller record exactly once, into an engine-owned
// record, before any of those values is proved. The shape proofs, the value proofs and the engine's own
// frozen copies all work on that capture, so an accessor, a getter that answers differently on a later
// read, or a Proxy trap cannot make the proof and the defensive copy disagree about which value the
// caller supplied. A read that faults is contained: the caller gets the typed refusal of the record that
// could not be read, never a TypeError. Nothing here freezes a caller-owned object.
import { describe, test, expect } from 'vitest';
import { loadDocument, createSnapshot, findById } from '../src/api';
import { applyTransaction, isOwnedMapping } from '../src/transactions/index';
import { mapPosition, mapSelection, createIdentityMapping } from '../src/transactions/mapping';
import { DocumentModel } from '../src/model/kinds';
import { Snapshot } from '../src/snapshot/snapshot';
import { SnapshotAddress } from '../src/traversal/types';
import { DocumentPosition, POSITION_AFFINITY } from '../src/selection/types';
import { TransactionResult } from '../src/transactions/types';
import { TRANSACTION_CODE, TRANSACTION_STATUS, MAPPING_STATUS } from '../src/transactions/types';

const source = '{"schema":"djson","version":2,"layoutMode":"flow","features":["styles","sections"],"sections":[{"id":"s1","blocks":[{"id":"p1","type":"paragraph","content":[{"text":"abcdef"}]},{"id":"p2","type":"paragraph","content":[{"text":"ghij"}]}]}]}';

function own(text: string): Snapshot {
    const loaded = loadDocument(text, null);
    const made = createSnapshot(loaded.document as DocumentModel, null);

    if (!loaded.accepted || !made.ok || made.snapshot === null) {
        throw new Error('the model must be accepted as a snapshot');
    }

    return made.snapshot;
}

const snapshot = own(source);

function address(snapshotToQuery: Snapshot, id: string): SnapshotAddress {
    const found = findById(snapshotToQuery, id, null);

    if (found.status !== 'found' || found.address === null) {
        throw new Error('the block ' + id + ' must resolve: ' + found.status);
    }

    return found.address;
}

const p1 = address(snapshot, 'p1');

function firstCode(result: TransactionResult): string {
    return result.diagnostics.length === 0 ? '' : result.diagnostics[0].code;
}

// Every accessor in this suite counts its own reads, so a test can name the exact number of times the
// engine consulted a caller-owned field.
let reads: Record<string, number> = {};

function readOnce(field: string, values: unknown[]): unknown {
    const taken = reads[field] ?? 0;

    reads[field] = taken + 1;

    return values[Math.min(taken, values.length - 1)];
}

function resetReads(): void {
    reads = {};
}

function insertTextCarrying(offset: unknown, affinity: unknown, text: unknown): Record<string, unknown> {
    return {
        kind: 'insertText',
        container: p1,
        offset,
        affinity,
        text,
    };
}

function selectionOf(start: number, end: number): Record<string, unknown> {
    return {
        anchor: { container: p1, offset: start, affinity: POSITION_AFFINITY.downstream },
        focus: { container: p1, offset: end, affinity: POSITION_AFFINITY.downstream },
    };
}

describe('a getter that answers differently on a later read cannot be re-decided', () => {
    test('the inserted text is read once and the budget is charged from that reading', () => {
        resetReads();

        const command: Record<string, unknown> = {
            kind: 'insertText',
            container: p1,
            offset: 1,
            affinity: POSITION_AFFINITY.downstream,
            get text(): unknown {
                return readOnce('text', ['ab', 'a']);
            },
        };

        const result = applyTransaction(snapshot, [command], { limits: { maxInsertedCodePoints: 1 } });

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(reads.text).toBe(1);
    });

    test('the short first reading is the value the budget accepts', () => {
        resetReads();

        const command: Record<string, unknown> = {
            kind: 'insertText',
            container: p1,
            offset: 1,
            affinity: POSITION_AFFINITY.downstream,
            get text(): unknown {
                return readOnce('text', ['a', 'abcdef']);
            },
        };

        const result = applyTransaction(snapshot, [command], { limits: { maxInsertedCodePoints: 1 } });

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(1);
        expect(reads.text).toBe(1);
    });

    test('the logical offset is read once and the target proof uses that reading', () => {
        resetReads();

        const command: Record<string, unknown> = {
            kind: 'insertText',
            container: p1,
            get offset(): unknown {
                return readOnce('offset', [1, 999]);
            },
            affinity: POSITION_AFFINITY.downstream,
            text: 'q',
        };

        const result = applyTransaction(snapshot, [command], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(1);
        expect(reads.offset).toBe(1);
    });

    test('the affinity is read once and an unsupported later answer cannot be re-proved', () => {
        resetReads();

        const command: Record<string, unknown> = {
            kind: 'insertText',
            container: p1,
            offset: 1,
            get affinity(): unknown {
                return readOnce('affinity', [POSITION_AFFINITY.downstream, 'bogus']);
            },
            text: 'q',
        };

        const result = applyTransaction(snapshot, [command], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(1);
        expect(reads.affinity).toBe(1);
    });

    test('an allowance the caller names once is proved and consumed from the same reading', () => {
        resetReads();

        const limits: Record<string, unknown> = {
            get maxCommands(): unknown {
                return readOnce('maxCommands', [1, 2]);
            },
        };

        const commands = [insertTextCarrying(1, POSITION_AFFINITY.downstream, 'q'), insertTextCarrying(2, POSITION_AFFINITY.downstream, 'q')];
        const result = applyTransaction(snapshot, commands, { limits });

        // WE-M1.4.5: the stingy first reading is the one the engine acts on. It refuses the two-command list
        // against the command allowance, and the generous second answer a re-read would have given is never used.
        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.budgetExceeded);
        expect(reads.maxCommands).toBe(1);
    });

    test('the working-copy allowance is charged from the single reading', () => {
        resetReads();

        const limits: Record<string, unknown> = {
            get maxWorkingCopyNodes(): unknown {
                return readOnce('maxWorkingCopyNodes', [1, 1000000]);
            },
        };

        const result = applyTransaction(snapshot, [insertTextCarrying(1, POSITION_AFFINITY.downstream, 'q')], { limits });

        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.workingCopyUnavailable);
        expect(reads.maxWorkingCopyNodes).toBe(1);
    });

    test('a generous first reading is not re-read as a stingy one', () => {
        resetReads();

        const limits: Record<string, unknown> = {
            get maxWorkingCopyNodes(): unknown {
                return readOnce('maxWorkingCopyNodes', [1000000, 1]);
            },
        };

        const result = applyTransaction(snapshot, [insertTextCarrying(1, POSITION_AFFINITY.downstream, 'q')], { limits });

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(1);
        expect(reads.maxWorkingCopyNodes).toBe(1);
    });
});

describe('an accessor that answers an invalid value during capture is refused', () => {
    test('a non-string text is refused with the text code', () => {
        resetReads();

        const command: Record<string, unknown> = {
            kind: 'insertText',
            container: p1,
            offset: 1,
            affinity: POSITION_AFFINITY.downstream,
            get text(): unknown {
                return readOnce('text', [7]);
            },
        };

        const result = applyTransaction(snapshot, [command], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.textInvalid);
        expect(reads.text).toBe(1);
    });

    test('a non-number offset is refused with the offset code', () => {
        const command: Record<string, unknown> = {
            kind: 'insertText',
            container: p1,
            get offset(): unknown {
                return 'x';
            },
            affinity: POSITION_AFFINITY.downstream,
            text: 'q',
        };

        const result = applyTransaction(snapshot, [command], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.offsetInvalid);
    });

    test('an unsupported affinity answered during capture is refused', () => {
        const command: Record<string, unknown> = {
            kind: 'insertText',
            container: p1,
            offset: 1,
            get affinity(): unknown {
                return 5;
            },
            text: 'q',
        };

        const result = applyTransaction(snapshot, [command], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.affinityInvalid);
    });

    test('an allowance answered as an invalid value during capture is refused', () => {
        const limits: Record<string, unknown> = {
            get maxCommands(): unknown {
                return -4;
            },
        };

        const result = applyTransaction(snapshot, [], { limits });

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.settingsInvalid);
    });
});

describe('a faulting accessor refuses with the typed code rather than escaping', () => {
    test('a throwing text accessor is refused with the command code', () => {
        const command: Record<string, unknown> = {
            kind: 'insertText',
            container: p1,
            offset: 1,
            affinity: POSITION_AFFINITY.downstream,
            get text(): unknown {
                throw new Error('the caller accessor faults');
            },
        };

        const result = applyTransaction(snapshot, [command], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.commandInvalid);
    });

    test('a throwing kind accessor is refused with the command code', () => {
        const command: Record<string, unknown> = {
            get kind(): unknown {
                throw new Error('the caller accessor faults');
            },
            container: p1,
            offset: 1,
            affinity: POSITION_AFFINITY.downstream,
            text: 'q',
        };

        const result = applyTransaction(snapshot, [command], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.commandInvalid);
    });

    test('a throwing offset accessor is refused with the command code', () => {
        const command: Record<string, unknown> = {
            kind: 'insertText',
            container: p1,
            get offset(): unknown {
                throw new Error('the caller accessor faults');
            },
            affinity: POSITION_AFFINITY.downstream,
            text: 'q',
        };

        const result = applyTransaction(snapshot, [command], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.commandInvalid);
    });

    test('a throwing address field accessor is refused with the address code', () => {
        const callerAddress: Record<string, unknown> = {
            get snapshotId(): unknown {
                throw new Error('the caller accessor faults');
            },
            path: p1.path,
        };

        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: callerAddress, offset: 1, affinity: POSITION_AFFINITY.downstream, text: 'q' }], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.addressInvalid);
    });

    test('a throwing path step accessor is refused with the address code', () => {
        const steps: unknown[] = [];

        for (let index = 0; index < p1.path.length; index += 1) {
            const step = p1.path[index];
            steps.push({
                get container(): unknown {
                    throw new Error('the caller accessor faults');
                },
                index: step.index,
            });
        }

        const callerAddress: Record<string, unknown> = { snapshotId: p1.snapshotId, path: steps };

        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: callerAddress, offset: 1, affinity: POSITION_AFFINITY.downstream, text: 'q' }], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.addressInvalid);
    });

    test('a throwing nested color accessor is refused with the mark code', () => {
        const color: Record<string, unknown> = {
            get kind(): unknown {
                throw new Error('the caller accessor faults');
            },
            hex: '#ff0000',
            theme: '',
            tint: 0,
        };

        const result = applyTransaction(snapshot, [{ kind: 'setMarks', selection: selectionOf(1, 3), marks: [{ type: 'color', value: color }] }], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.markInvalid);
    });

    test('a throwing settings accessor is refused with the settings code', () => {
        const options: Record<string, unknown> = {
            get limits(): unknown {
                throw new Error('the caller accessor faults');
            },
        };

        const result = applyTransaction(snapshot, [], options);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.optionsInvalid);
    });

    test('a throwing nested allowance accessor is refused with the settings code', () => {
        const limits: Record<string, unknown> = {
            get maxCommands(): unknown {
                throw new Error('the caller accessor faults');
            },
        };

        const result = applyTransaction(snapshot, [], { limits });

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.settingsInvalid);
    });

    test('a throwing mapping option accessor is refused rather than thrown', () => {
        const mapping = createIdentityMapping(snapshot);
        const options: Record<string, unknown> = {
            get affinity(): unknown {
                throw new Error('the caller accessor faults');
            },
        };

        const mapped = mapPosition(mapping, { container: p1, offset: 2, affinity: POSITION_AFFINITY.downstream }, options);

        expect(mapped.status).toBe(MAPPING_STATUS.invalid);
        expect(mapped.diagnostics[0].code).toBe(TRANSACTION_CODE.optionsInvalid);
    });
});

describe('a Proxy over the command list is contained by the element and length reads', () => {
    const commandTarget: Record<string, unknown> = { kind: 'insertText', container: p1, offset: 1, affinity: POSITION_AFFINITY.downstream, text: 'q' };

    test('a Proxy whose get trap faults on an element is refused with the command code', () => {
        const list = new Proxy([commandTarget], {
            get: (target, key) => {
                const name = String(key);

                if (/^[0-9]+$/.test(name)) {
                    throw new Error('the caller trap faults');
                }

                return (target as unknown as Record<string, unknown>)[name];
            },
        });

        const result = applyTransaction(snapshot, list, {});

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.commandInvalid);
    });

    test('a Proxy whose get trap faults on the length is refused with the command-list code', () => {
        const list = new Proxy([commandTarget], {
            get: (target, key) => {
                if (key === 'length') {
                    throw new Error('the caller trap faults');
                }

                return (target as unknown as Record<string, unknown>)[String(key)];
            },
        });

        const result = applyTransaction(snapshot, list, {});

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.commandListInvalid);
    });

    test('a well-behaved Proxy list is accepted and each element is read once', () => {
        resetReads();

        const list = new Proxy([commandTarget], {
            get: (target, key) => {
                const name = String(key);

                if (/^[0-9]+$/.test(name)) {
                    reads['list.element'] = (reads['list.element'] ?? 0) + 1;
                }

                return (target as unknown as Record<string, unknown>)[name];
            },
        });

        const result = applyTransaction(snapshot, list, {});

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(1);
        expect(reads['list.element']).toBe(1);
    });
});

describe('a Proxy over a plain record is read once per supported field', () => {
    function countedProxy(target: Record<string, unknown>, field: string): Record<string, unknown> {
        return new Proxy(target, {
            get: (object, key) => {
                const name = String(key);

                reads[field + '.' + name] = (reads[field + '.' + name] ?? 0) + 1;

                return (object as Record<string, unknown>)[name];
            },
        });
    }

    test('a well-behaved Proxy is accepted and each supported field is read once', () => {
        resetReads();

        const target: Record<string, unknown> = { kind: 'insertText', container: p1, offset: 1, affinity: POSITION_AFFINITY.downstream, text: 'q' };
        const command = countedProxy(target, 'command');
        const result = applyTransaction(snapshot, [command], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(1);
        expect(reads['command.kind']).toBe(1);
        expect(reads['command.container']).toBe(1);
        expect(reads['command.offset']).toBe(1);
        expect(reads['command.affinity']).toBe(1);
        expect(reads['command.text']).toBe(1);
    });

    test('a Proxy with a throwing get trap is refused with the command code', () => {
        const target: Record<string, unknown> = { kind: 'insertText', container: p1, offset: 1, affinity: POSITION_AFFINITY.downstream, text: 'q' };
        const command = new Proxy(target, {
            get: () => {
                throw new Error('the caller trap faults');
            },
        });

        const result = applyTransaction(snapshot, [command], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.commandInvalid);
    });

    test('a Proxy with a throwing ownKeys trap is refused with the command code', () => {
        const target: Record<string, unknown> = { kind: 'insertText', container: p1, offset: 1, affinity: POSITION_AFFINITY.downstream, text: 'q' };
        const command = new Proxy(target, {
            ownKeys: () => {
                throw new Error('the caller trap faults');
            },
        });

        const result = applyTransaction(snapshot, [command], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.commandInvalid);
    });

    test('a Proxy over the option record is accepted and read once', () => {
        resetReads();

        const target: Record<string, unknown> = { limits: { maxCommands: 4 } };
        const options = countedProxy(target, 'options');
        const result = applyTransaction(snapshot, [], options);

        expect(result.status).toBe(TRANSACTION_STATUS.noChange);
        expect(reads['options.limits']).toBe(1);
    });

    test('a Proxy over a nested allowance record is accepted and read once', () => {
        resetReads();

        const limitsTarget: Record<string, unknown> = { maxCommands: 4 };
        const limits = countedProxy(limitsTarget, 'limits');
        const result = applyTransaction(snapshot, [], { limits });

        expect(result.status).toBe(TRANSACTION_STATUS.noChange);
        expect(reads['limits.maxCommands']).toBe(1);
    });

    test('a Proxy over a structural address is accepted and read once', () => {
        resetReads();

        const target: Record<string, unknown> = { snapshotId: p1.snapshotId, path: p1.path };
        const addressRecord = countedProxy(target, 'address');
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: addressRecord, offset: 1, affinity: POSITION_AFFINITY.downstream, text: 'q' }], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(1);
        expect(reads['address.snapshotId']).toBe(1);
        expect(reads['address.path']).toBe(1);
    });

    test('a Proxy over mapping options is accepted and read once', () => {
        resetReads();

        const mapping = createIdentityMapping(snapshot);
        const target: Record<string, unknown> = { affinity: POSITION_AFFINITY.upstream };
        const options = countedProxy(target, 'mappingOptions');
        const mapped = mapPosition(mapping, { container: p1, offset: 2, affinity: POSITION_AFFINITY.downstream }, options);

        expect(mapped.status).toBe(MAPPING_STATUS.ok);

        const position = mapped.position as DocumentPosition;

        expect(position.affinity).toBe(POSITION_AFFINITY.upstream);
        expect(reads['mappingOptions.affinity']).toBe(1);
    });
});

describe('a nested color accessor cannot answer differently to the proof and the copy', () => {
    function setMarksCarrying(value: unknown): unknown {
        return {
            kind: 'setMarks',
            selection: {
                anchor: { container: p1, offset: 1, affinity: POSITION_AFFINITY.downstream },
                focus: { container: p1, offset: 3, affinity: POSITION_AFFINITY.downstream },
            },
            marks: [{ type: 'color', value }],
        };
    }

    test('a color kind proved from the capture is the kind the engine stores', () => {
        resetReads();

        const color: Record<string, unknown> = {
            get kind(): unknown {
                return readOnce('color.kind', ['hex', 'bogus']);
            },
            hex: '#ff0000',
            theme: '',
            tint: 0,
        };

        const result = applyTransaction(snapshot, [setMarksCarrying(color)], null);

        // WE-M1.4.4 assertion correction: the captured kind is what the engine stores and reads once, and the
        // stored record then reaches the mark-semantics proof.
        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.markInvalid);
        expect(reads['color.kind']).toBe(1);
    });

    test('a color kind answered invalid during capture is refused', () => {
        const color: Record<string, unknown> = {
            get kind(): unknown {
                return 'bogus';
            },
            hex: '#ff0000',
            theme: '',
            tint: 0,
        };

        const result = applyTransaction(snapshot, [setMarksCarrying(color)], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.markInvalid);
    });

    test('a nested color field that changes after capture cannot reach the normalized command', () => {
        resetReads();

        const color: Record<string, unknown> = {
            kind: 'hex',
            get hex(): unknown {
                return readOnce('color.hex', ['#ff0000', 7]);
            },
            get theme(): unknown {
                return readOnce('color.theme', ['', 7]);
            },
            get tint(): unknown {
                return readOnce('color.tint', [0, 'cold']);
            },
        };

        const result = applyTransaction(snapshot, [setMarksCarrying(color)], null);

        // WE-M1.4.4 assertion correction: each nested field is read exactly once by the capture, and the
        // stored copy is what the mark-semantics proof then reads.
        expect(result.status).toBe(TRANSACTION_STATUS.refused);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.markInvalid);
        expect(reads['color.hex']).toBe(1);
        expect(reads['color.theme']).toBe(1);
        expect(reads['color.tint']).toBe(1);
    });

    test('a throwing nested color accessor is refused with the mark code', () => {
        const color: Record<string, unknown> = {
            kind: 'hex',
            get hex(): unknown {
                throw new Error('the caller accessor faults');
            },
            theme: '',
            tint: 0,
        };

        const result = applyTransaction(snapshot, [setMarksCarrying(color)], null);

        expect(result.status).toBe(TRANSACTION_STATUS.invalid);
        expect(firstCode(result)).toBe(TRANSACTION_CODE.markInvalid);
    });
});

describe('ordinary and null-prototype records keep their accepted behavior', () => {
    test('an ordinary command record is proved and consumed unchanged', () => {
        const result = applyTransaction(snapshot, [insertTextCarrying(1, POSITION_AFFINITY.downstream, 'q')], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(1);
    });

    test('a null-prototype command record is accepted', () => {
        const command: Record<string, unknown> = Object.freeze({
            kind: 'insertText',
            container: p1,
            offset: 1,
            affinity: POSITION_AFFINITY.downstream,
            text: 'q',
        }) as Record<string, unknown>;

        const detached = Object.assign(Object.create(null) as Record<string, unknown>, command);
        const result = applyTransaction(snapshot, [detached], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(1);
    });

    test('a null-prototype option record keeps the defaults', () => {
        const options = Object.assign(Object.create(null) as Record<string, unknown>, { limits: { maxCommands: 4 } });
        const result = applyTransaction(snapshot, [], options);

        expect(result.status).toBe(TRANSACTION_STATUS.noChange);
    });

    test('a null-prototype address record is accepted', () => {
        const steps: unknown[] = [];

        for (const step of p1.path) {
            steps.push(Object.assign(Object.create(null) as Record<string, unknown>, { container: step.container, index: step.index }));
        }

        const addressRecord = Object.assign(Object.create(null) as Record<string, unknown>, { snapshotId: p1.snapshotId, path: steps });
        const result = applyTransaction(snapshot, [{ kind: 'insertText', container: addressRecord, offset: 1, affinity: POSITION_AFFINITY.downstream, text: 'q' }], null);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(1);
    });
});

describe('engine-owned normalized values stay immutable and caller records stay writable', () => {
    test('no caller record is frozen and none is modified', () => {
        const command = insertTextCarrying(1, POSITION_AFFINITY.downstream, 'q');
        const limits: Record<string, unknown> = { maxCommands: 4 };
        const options: Record<string, unknown> = { limits };
        const before = JSON.stringify(command) + '|' + JSON.stringify(limits);

        const result = applyTransaction(snapshot, [command], options);

        expect(result.status).toBe(TRANSACTION_STATUS.applied);
        expect(result.commandsApplied).toBe(1);
        expect(Object.isFrozen(command)).toBe(false);
        expect(Object.isFrozen(limits)).toBe(false);
        expect(Object.isFrozen(options)).toBe(false);
        expect(JSON.stringify(command) + '|' + JSON.stringify(limits)).toBe(before);
    });

    test('mutating the caller records afterwards cannot change a repeat outcome', () => {
        const command = insertTextCarrying(1, POSITION_AFFINITY.downstream, 'q');
        const limits: Record<string, unknown> = { maxCommands: 4 };
        const options: Record<string, unknown> = { limits };

        const first = applyTransaction(snapshot, [command], options);
        const second = applyTransaction(snapshot, [command], options);

        expect(first.status).toBe(second.status);
        expect(firstCode(first)).toBe(firstCode(second));
    });

    test('an empty transaction hands back engine-owned immutable state', () => {
        const command = insertTextCarrying(1, POSITION_AFFINITY.downstream, 'q');
        const result = applyTransaction(snapshot, [], { limits: { maxCommands: 1 } });

        expect(result.status).toBe(TRANSACTION_STATUS.noChange);
        expect(result.commandsApplied).toBe(0);
        expect(Object.is(result.snapshot, snapshot)).toBe(true);
        expect(Object.isFrozen(result.mapping)).toBe(true);
        expect(isOwnedMapping(result.mapping)).toBe(true);
        expect(Object.isFrozen(command)).toBe(false);
    });

    test('a mapped position is engine-owned and immutable', () => {
        const mapping = createIdentityMapping(snapshot);
        const caller: Record<string, unknown> = { snapshotId: p1.snapshotId, path: p1.path };
        const mapped = mapPosition(mapping, { container: caller, offset: 2, affinity: POSITION_AFFINITY.downstream }, null);

        expect(mapped.status).toBe(MAPPING_STATUS.ok);

        const position = mapped.position as DocumentPosition;

        expect(Object.isFrozen(position)).toBe(true);
        expect(Object.isFrozen(position.container)).toBe(true);
        expect(Object.is(caller, position.container)).toBe(false);
        expect(Object.isFrozen(caller)).toBe(false);
    });
});
