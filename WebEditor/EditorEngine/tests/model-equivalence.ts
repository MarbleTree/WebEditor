// Structural comparison helpers shared by the conformance runner and the targeted equivalence
// tests. The earlier fingerprint encoded a model into a delimited string and stopped descending
// past a fixed depth, so a difference below that depth was invisible. This comparison walks the
// whole supported model with no depth cap and no intermediate encoding: Maps and arrays are
// compared in their own order (insertion order for Maps, document order for arrays, which is the
// order the canonical writer emits), object members are compared by name and by presence, and
// authored numeric lexemes are compared as the text the document wrote.
export const DOM_VALUE_KINDS = ['object', 'array', 'string', 'number', 'boolean', 'null'];

function isDomValue(value: unknown): boolean {
    if (typeof value !== 'object' || value === null) {
        return false;
    }

    const kind = (value as Record<string, unknown>).kind;

    return typeof kind === 'string' && DOM_VALUE_KINDS.indexOf(kind) >= 0;
}

// The path of the first difference, or null when the two values are the same structure. A
// member that is absent and a member explicitly authored as undefined are different shapes, as
// are an empty collection and an absent one.
export function structuralDifference(left: unknown, right: unknown, path: string): string | null {
    if (left === null || right === null) {
        return left === right ? null : path;
    }

    if (left instanceof Map || right instanceof Map) {
        if (!(left instanceof Map) || !(right instanceof Map)) {
            return path;
        }

        const first = Array.from(left.entries());
        const second = Array.from(right.entries());

        if (first.length !== second.length) {
            return path;
        }

        for (let index = 0; index < first.length; index += 1) {
            const at = path + '.{' + index + '}';

            if (!isDomValue(first[index][0]) && !isDomValue(second[index][0])) {
                const key = structuralDifference(first[index][0], second[index][0], at + '.key');

                if (key !== null) {
                    return key;
                }
            }

            if (first[index][0] !== second[index][0]) {
                return at + '.key';
            }

            const value = structuralDifference(first[index][1], second[index][1], at + '.value');

            if (value !== null) {
                return value;
            }
        }

        return null;
    }

    if (Array.isArray(left) || Array.isArray(right)) {
        if (!Array.isArray(left) || !Array.isArray(right)) {
            return path;
        }

        if (left.length !== right.length) {
            return path;
        }

        for (let index = 0; index < left.length; index += 1) {
            const item = structuralDifference(left[index], right[index], path + '[' + index + ']');

            if (item !== null) {
                return item;
            }
        }

        return null;
    }

    if (typeof left === 'object' && typeof right === 'object') {
        const firstKeys = Object.keys(left);
        const secondKeys = Object.keys(right);

        if (firstKeys.length !== secondKeys.length) {
            return path;
        }

        for (let index = 0; index < firstKeys.length; index += 1) {
            if (firstKeys[index] !== secondKeys[index]) {
                return path;
            }

            const member = structuralDifference(
                (left as Record<string, unknown>)[firstKeys[index]],
                (right as Record<string, unknown>)[firstKeys[index]],
                path + '.' + firstKeys[index],
            );

            if (member !== null) {
                return member;
            }
        }

        return null;
    }

    return left === right ? null : path;
}

// Everything the engine carries as authored content: the names of preserved unknown members, the
// numeric lexemes held anywhere inside preserved payloads, and the preserved members authored as
// an explicit null. The walk is iterative and bounded by a visit count so a hand-built model
// cannot make it run forever.
export function preservedProbe(root: unknown): { names: string[]; lexemes: string[]; nulls: string[] } {
    const names: string[] = [];
    const lexemes: string[] = [];
    const nulls: string[] = [];
    const stack: unknown[] = [root];
    let visited = 0;

    while (stack.length > 0) {
        const value = stack.pop();

        visited += 1;

        if (visited > 200000) {
            break;
        }

        if (value instanceof Map) {
            for (const entry of value) {
                if (isDomValue(entry[1])) {
                    names.push(entry[0]);

                    const kind = (entry[1] as Record<string, unknown>).kind;

                    if (kind === 'null') {
                        nulls.push(entry[0]);
                    }
                }

                stack.push(entry[0]);
                stack.push(entry[1]);
            }

            continue;
        }

        if (Array.isArray(value)) {
            for (const item of value) {
                stack.push(item);
            }

            continue;
        }

        if (typeof value === 'object' && value !== null) {
            const record = value as Record<string, unknown>;

            if (record.kind === 'number' && typeof record.lexeme === 'string') {
                lexemes.push(record.lexeme);
            }

            for (const key of Object.keys(record)) {
                stack.push(record[key]);
            }
        }
    }

    return { names, lexemes, nulls };
}
