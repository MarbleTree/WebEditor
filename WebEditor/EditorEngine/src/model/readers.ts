// The member readers the binder runs over the accepted DOM. Each one reports the path that
// carries a value of the wrong JSON kind and reads as absent, so a refusal can be explained
// rather than guessed at.

import { DomValue, DomString, DomNumber, DomBool, DomArray, DomObject } from '../serialization/wire';
import { CODE, BindContext, boundedKey } from '../validation/diagnostics';
import { INT_MIN, INT_MAX, LONG_MIN, LONG_MAX, isIntegralToken, numberIntoRange, integerTokenText, doubleOfNumber, isWithinRawJsonBounds } from './numeric';
import { LengthValue, ColorValue } from './kinds';

export function memberPath(path: string, name: string): string {
    return path === '' ? name : path + '.' + name;
}

export function elementPath(path: string, index: number): string {
    return path + '[' + index + ']';
}

export function textMember(ctx: BindContext, value: DomValue | null, path: string): string {
    if (value === null) {
        return '';
    }

    if (value.kind === 'string') {
        return (value as DomString).value;
    }

    ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a JSON string; the value is reported rather than coerced.', path);
    return '';
}

export function textOrNullMember(ctx: BindContext, value: DomValue | null, path: string): string | null {
    if (value === null || value.kind === 'null') {
        return null;
    }

    if (value.kind === 'string') {
        return (value as DomString).value;
    }

    ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a JSON string; the value is reported rather than coerced.', path);
    return null;
}

export function boolMember(ctx: BindContext, value: DomValue | null, path: string): boolean {
    if (value === null) {
        return false;
    }

    if (value.kind === 'boolean') {
        return (value as DomBool).value;
    }

    ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a JSON boolean; the value is reported rather than coerced.', path);
    return false;
}

export function boolOrNullMember(ctx: BindContext, value: DomValue | null, path: string): boolean | null {
    if (value === null || value.kind === 'null') {
        return null;
    }

    if (value.kind === 'boolean') {
        return (value as DomBool).value;
    }

    ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a JSON boolean; the value is reported rather than coerced.', path);
    return false;
}

export function intMember(ctx: BindContext, value: DomValue | null, path: string): number {
    const value32 = intMemberOf(ctx, value, path, false);

    return value32 === null ? 0 : value32;
}

export function intOrNullMember(ctx: BindContext, value: DomValue | null, path: string): number | null {
    return intMemberOf(ctx, value, path, true);
}

function intMemberOf(ctx: BindContext, value: DomValue | null, path: string, nullable: boolean): number | null {
    if (value === null) {
        return null;
    }

    if (value.kind === 'null') {
        if (nullable) {
            return null;
        }

        ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a JSON number; the value is reported rather than coerced.', path);
        return 0;
    }

    if (value.kind !== 'number') {
        ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a JSON number; the value is reported rather than coerced.', path);
        return nullable ? null : 0;
    }

    const lexeme = (value as DomNumber).lexeme;

    if (!isIntegralToken(lexeme)) {
        ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not an integer.', path);
        return null;
    }

    const value32 = numberIntoRange(lexeme, INT_MIN, INT_MAX);

    if (value32 === null) {
        ctx.note(CODE.limitExceeded, 'the property at ' + path + ' is outside the integer range the model allows.', path);
        return null;
    }

    return value32;
}

export function byteMember(ctx: BindContext, value: DomValue | null, path: string): string | null {
    if (value === null || value.kind === 'null') {
        return null;
    }

    if (value.kind !== 'number') {
        ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a JSON number.', path);
        return null;
    }

    const lexeme = (value as DomNumber).lexeme;

    if (!isIntegralToken(lexeme)) {
        ctx.note(CODE.nonFiniteNumber, 'the property at ' + path + ' is not a whole number of bytes.', path);
        return null;
    }

    const exact = integerTokenText(lexeme, LONG_MIN, LONG_MAX);

    if (exact === null) {
        ctx.note(CODE.limitExceeded, 'the property at ' + path + ' is outside the byte count the model allows.', path);
        return null;
    }

    return exact;
}

export function lengthMember(ctx: BindContext, value: DomValue | null, path: string): LengthValue | null {
    if (value === null || value.kind === 'null') {
        return null;
    }

    if (value.kind === 'number') {
        const number = doubleOfNumber((value as DomNumber).lexeme);

        if (number === null) {
            ctx.note(CODE.nonFiniteNumber, 'the property at ' + path + ' has no finite double the model can hold.', path);
            return null;
        }

        return { unit: 'pt', value: number };
    }

    if (value.kind === 'string') {
        const text = (value as DomString).value;

        if (text.length > 0 && text.endsWith('%')) {
            const prefix = text.slice(0, text.length - 1);

            if (!/^[+-]?[0-9]+([.][0-9]+)?$/.test(prefix)) {
                ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not written as a finite number followed by a percent sign.', path);
                return null;
            }

            return { unit: 'percent', value: Number(prefix) };
        }

        ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a JSON number in points or a percentage string such as "50%".', path);
        return null;
    }

    ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a length.', path);
    return null;
}

export function pixelMember(ctx: BindContext, value: DomValue | null, path: string): number | null {
    if (value === null || value.kind === 'null') {
        return null;
    }

    if (value.kind === 'number') {
        const number = doubleOfNumber((value as DomNumber).lexeme);

        if (number === null) {
            ctx.note(CODE.nonFiniteNumber, 'the property at ' + path + ' has no finite double the model can hold.', path);
            return null;
        }

        return number;
    }

    ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a JSON number of CSS pixels.', path);
    return null;
}

export function doubleMember(ctx: BindContext, value: DomValue | null, path: string): number | null {
    if (value === null || value.kind === 'null') {
        return null;
    }

    if (value.kind === 'number') {
        return doubleOfNumber((value as DomNumber).lexeme);
    }

    ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a JSON number.', path);
    return null;
}

export function colorMember(ctx: BindContext, value: DomValue | null, path: string): ColorValue | null {
    if (value === null || value.kind === 'null') {
        return null;
    }

    if (value.kind === 'string') {
        const text = (value as DomString).value;

        if (text === 'auto') {
            return { kind: 'auto', hex: '', theme: '', tint: 1 };
        }

        if (text.length > 0 && text[0] === '#') {
            return { kind: 'hex', hex: text.slice(1), theme: '', tint: 1 };
        }

        ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a colour literal, the keyword auto, or a theme reference.', path);
        return null;
    }

    if (value.kind === 'object') {
        const holder = value as DomObject;
        const color: ColorValue = { kind: 'theme', hex: '', theme: '', tint: 1 };

        for (const [name, child] of holder.members) {
            if (name === 'theme') {
                color.theme = textMember(ctx, child, memberPath(path, name));
                continue;
            }

            if (name === 'tint') {
                if (child === null || child.kind === 'null') {
                    continue;
                }

                if (child.kind !== 'number') {
                    ctx.note(CODE.typeMismatch, 'the property at ' + path + '.tint is not a JSON number.', path);
                    continue;
                }

                color.tint = Number((child as DomNumber).lexeme);
                continue;
            }

            ctx.noteUnrepresentable(name, path);
        }

        return color;
    }

    ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a colour.', path);
    return null;
}

export function arrayItems(ctx: BindContext, value: DomValue | null, path: string): DomValue[] {
    if (value === null) {
        return [];
    }

    if (value.kind === 'array') {
        return (value as DomArray).items;
    }

    ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a JSON array.', path);
    return [];
}

export function stringItems(ctx: BindContext, items: DomValue[], path: string): string[] {
    const out: string[] = [];

    for (let index = 0; index < items.length; index += 1) {
        const item = items[index];

        if (item.kind === 'string') {
            out.push((item as DomString).value);
            continue;
        }

        ctx.note(CODE.typeMismatch, 'the element at ' + elementPath(path, index) + ' is not a JSON string.', elementPath(path, index));
    }

    return out;
}

// Unknown content is preserved in its contract-defined location. A holder with no carrier
// refuses the document rather than dropping the property.
export function preserveOrRefuse(
    ctx: BindContext,
    name: string,
    value: DomValue,
    path: string,
    bag: Map<string, DomValue> | null,
    unrepresentablePath: string | null,
): void {
    const at = memberPath(path, name);

    if (bag === null) {
        ctx.noteUnrepresentable(name, unrepresentablePath === null ? at : unrepresentablePath);
        return;
    }

    if (!isWithinRawJsonBounds(value)) {
        ctx.note(CODE.limitExceeded, 'the property at ' + at + ' is larger than the raw-JSON allowance the boundary allows.', at);
        return;
    }

    bag.set(name, value);
}
