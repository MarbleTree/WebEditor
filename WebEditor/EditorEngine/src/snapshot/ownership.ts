// WE-M1.2: independent structural copying of the supported canonical model.
//
// A snapshot owns its model, so the copy happens here rather than being borrowed from the caller.
// Three rules shape this pass:
//
//   1. It is table-driven. The same descriptor table the boundary gate uses drives the copy, so
//      every property the gate accepts is a property the copy carries, and a property neither of
//      them names cannot survive into an owned model.
//   2. It is iterative. Depth lives in a worklist, so a deeply nested document cannot exhaust the
//      JavaScript stack.
//   3. It is bounded. Nodes are counted as they are created, and an object that is its own ancestor
//      is reported as a cycle rather than copied forever.
//
// JSON round-tripping is deliberately absent: it cannot carry Map, it rewrites numeric lexemes, and
// it drops undefined. A shallow spread is equally absent: it aliases every nested container. Nothing
// below shares structure with the caller's model, so no alias the caller kept can reach the snapshot.
import { DocumentModel, ExtensionPayload } from '../model/kinds';
import { DomValue, DomObject, DomArray } from '../serialization/wire';
import { SHAPE_ENTRIES, isPlainModelObject } from '../validation/model-shape';
import { ModelLimits } from '../validation/limits';

const PRIMITIVE_CODES = ['s', 'S', 'n', 'N', 'b', 'B', 'sa', 'sdjson', 'ntwo', 'sflow', 'u'];

const DOM_SCALAR_KINDS = ['string', 'number', 'boolean', 'null'];

/** How deep a preserved payload may nest before the copy refuses it. */
const PAYLOAD_DEPTH_BOUND = 256;

export interface CopyOutcome {
    model: DocumentModel | null;
    nodes: number;
    cycles: number;
    overBudget: boolean;
}

interface HolderFrame {
    source: unknown;
    target: Record<string, unknown>;
    kind: string;
    depth: number;
    close: boolean;
}

interface DomFrame {
    source: DomValue;
    target: DomValue;
    depth: number;
}

export function copyCanonicalModel(model: DocumentModel, limits: ModelLimits): CopyOutcome {
    let nodes = 0;
    let cycles = 0;
    let overBudget = false;
    let refused = false;

    const holderStack: HolderFrame[] = [];
    const domStack: DomFrame[] = [];

    /**
     * Copy one preserved DOM value, returning the finished copy. Containers get a fresh shell that a
     * frame fills later, which keeps the pass iterative while the return value stays in place.
     */
    function copyDomValue(source: DomValue, depth: number): DomValue | null {
        if (depth > PAYLOAD_DEPTH_BOUND) {
            refused = true;

            return null;
        }

        const kind = (source as unknown as Record<string, unknown>)['kind'];

        if (typeof kind !== 'string') {
            refused = true;

            return null;
        }

        if (DOM_SCALAR_KINDS.indexOf(kind) >= 0) {
            if (kind === 'null') {
                return { kind: 'null' } as unknown as DomValue;
            }

            if (kind === 'number') {
                return { kind: 'number', lexeme: (source as unknown as { lexeme: unknown }).lexeme } as unknown as DomValue;
            }

            return { kind, value: (source as unknown as { value: unknown }).value } as unknown as DomValue;
        }

        if (kind === 'object') {
            const target = { kind: 'object', members: new Map<string, DomValue>() } as unknown as DomObject;

            domStack.push({ source, target, depth });

            return target;
        }

        if (kind === 'array') {
            const target = { kind: 'array', items: [] as unknown as DomArray['items'] } as unknown as DomArray;

            domStack.push({ source, target, depth });

            return target;
        }

        refused = true;

        return null;
    }

    function fillDomFrame(frame: DomFrame): void {
        const kind = (frame.source as unknown as Record<string, unknown>)['kind'];
        const sourceMembers = (frame.source as unknown as Record<string, unknown>)['members'];
        const sourceItems = (frame.source as unknown as Record<string, unknown>)['items'];

        if (kind === 'object') {
            const targetMembers = (frame.target as unknown as Record<string, unknown>)['members'] as unknown as Map<string, DomValue>;

            for (const [name, value] of (sourceMembers as unknown as Map<string, DomValue>).entries()) {
                const copy = copyDomValue(value, frame.depth + 1);

                if (copy === null) {
                    return;
                }

                targetMembers.set(name, copy);
            }

            return;
        }

        const targetItems = (frame.target as unknown as Record<string, unknown>)['items'] as unknown as DomValue[];

        for (const value of sourceItems as unknown as DomValue[]) {
            const copy = copyDomValue(value, frame.depth + 1);

            if (copy === null) {
                return;
            }

            targetItems.push(copy);
        }
    }

    const rootTarget: Record<string, unknown> = {};

    holderStack.push({ source: model, target: rootTarget, kind: 'Document', depth: 0, close: false });

    /** Objects on the current root-to-node path, so a self-containing object is a cycle, not depth. */
    const ancestors = new Set<unknown>();

    while (holderStack.length > 0 || domStack.length > 0) {
        if (domStack.length > 0) {
            const frame = domStack.pop();

            if (frame === undefined) {
                continue;
            }

            fillDomFrame(frame);

            if (refused) {
                break;
            }

            continue;
        }

        const frame = holderStack.pop();

        if (frame === undefined) {
            continue;
        }

        if (frame.close) {
            ancestors.delete(frame.source);

            continue;
        }

        if (ancestors.has(frame.source)) {
            cycles += 1;

            continue;
        }

        if (nodes >= limits.maxNodes) {
            overBudget = true;

            break;
        }

        nodes += 1;
        ancestors.add(frame.source);
        holderStack.push({ source: frame.source, target: frame.target, kind: frame.kind, depth: frame.depth, close: true });

        const entries = SHAPE_ENTRIES[frame.kind];
        const source = frame.source as unknown as Record<string, unknown>;
        const target = frame.target;

        for (let index = 0; index < entries.length; index += 1) {
            const [name, code, kindName] = entries[index];
            const value = source[name];

            if (PRIMITIVE_CODES.indexOf(code) >= 0) {
                target[name] = value;

                continue;
            }

            if (code === 'sa') {
                target[name] = (value as unknown as string[] | null ?? []).slice();

                continue;
            }

            if (code === 'ob') {
                const bag = new Map<string, DomValue>();

                target[name] = bag;

                for (const [key, entry] of (value as unknown as Map<string, DomValue> | null ?? new Map()).entries()) {
                    const copy = copyDomValue(entry, frame.depth + 1);

                    if (copy === null) {
                        refused = true;

                        break;
                    }

                    bag.set(key, copy);
                }

                if (refused) {
                    break;
                }

                continue;
            }

            if (code === 'xm') {
                const carriers = new Map<string, ExtensionPayload>();

                target[name] = carriers;

                for (const [key, entry] of (value as unknown as Map<string, ExtensionPayload> | null ?? new Map()).entries()) {
                    const fresh = {} as Record<string, unknown>;

                    carriers.set(key, fresh as unknown as ExtensionPayload);
                    holderStack.push({ source: entry, target: fresh, kind: 'ExtensionPayload', depth: frame.depth + 1, close: false });
                }

                continue;
            }

            if (code === 'dv') {
                if (value === null || value === undefined) {
                    target[name] = null;

                    continue;
                }

                const copy = copyDomValue(value as unknown as DomValue, frame.depth + 1);

                if (copy === null) {
                    refused = true;

                    break;
                }

                target[name] = copy;

                continue;
            }

            if (value === null || value === undefined) {
                target[name] = null;

                continue;
            }

            if (code === 'a') {
                const list: unknown[] = [];

                target[name] = list;

                for (const entry of value as unknown as unknown[]) {
                    const fresh = {} as Record<string, unknown>;

                    list.push(fresh);
                    holderStack.push({ source: entry, target: fresh, kind: kindName, depth: frame.depth + 1, close: false });
                }

                continue;
            }

            if (code === 'm' || code === 'M') {
                const map = new Map<string, unknown>();

                target[name] = map;

                for (const [key, entry] of (value as unknown as Map<string, unknown>).entries()) {
                    const fresh = {} as Record<string, unknown>;

                    map.set(key, fresh);
                    holderStack.push({ source: entry, target: fresh, kind: kindName, depth: frame.depth + 1, close: false });
                }

                continue;
            }

            if (!isPlainModelObject(value)) {
                refused = true;

                break;
            }

            const fresh = {} as Record<string, unknown>;

            target[name] = fresh;
            holderStack.push({ source: value, target: fresh, kind: kindName, depth: frame.depth + 1, close: false });
        }

        if (refused) {
            break;
        }
    }

    if (refused || overBudget || cycles > 0) {
        return { model: null, nodes, cycles, overBudget: overBudget || refused };
    }

    return { model: rootTarget as unknown as DocumentModel, nodes, cycles, overBudget: false };
}
