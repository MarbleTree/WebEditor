// Numeric handling for the read boundary. Every conversion works over the authored token
// text, never over a double, so an extreme exponent cannot be scaled out into a digit run
// and a value JavaScript cannot hold (1e401, 1e-400, 9007199254740993) survives intact.

import { DomValue, DomObject, DomArray } from '../serialization/wire';

export const INT_MIN = -2147483648;
export const INT_MAX = 2147483647;
export const LONG_MIN = -9223372036854775808;
export const LONG_MAX = 9223372036854775807;
export const RAW_JSON_MAX_NODES = 4096;
export const RAW_JSON_MAX_DEPTH = 64;

export interface TokenParts {
    negative: boolean;
    digits: string;
    fractionDigits: number;
    exponent: number;
}

function isDigitAt(text: string, at: number): boolean {
    return at < text.length && text[at] >= '0' && text[at] <= '9';
}

// The shared JSON number grammar, taken over the token text the wire layer already accepted.
// A token the grammar does not accept yields null, which is the same answer both drivers give.
export function splitNumberToken(lexeme: string): TokenParts | null {
    let at = 0;
    let negative = false;

    if (at < lexeme.length && lexeme[at] === '-') {
        negative = true;
        at += 1;
    }

    const integerStart = at;

    while (isDigitAt(lexeme, at)) {
        at += 1;
    }

    const integerDigits = lexeme.slice(integerStart, at);

    if (integerDigits === '' || integerDigits.length > 1 && integerDigits[0] === '0') {
        return null;
    }

    let fraction = '';

    if (at < lexeme.length && lexeme[at] === '.') {
        at += 1;
        const fractionStart = at;

        while (isDigitAt(lexeme, at)) {
            at += 1;
        }

        fraction = lexeme.slice(fractionStart, at);

        if (fraction === '') {
            return null;
        }
    }

    let exponent = 0;

    if (at < lexeme.length && (lexeme[at] === 'e' || lexeme[at] === 'E')) {
        at += 1;
        let sign = 1;

        if (at < lexeme.length && (lexeme[at] === '+' || lexeme[at] === '-')) {
            if (lexeme[at] === '-') {
                sign = -1;
            }

            at += 1;
        }

        const exponentStart = at;

        while (isDigitAt(lexeme, at)) {
            at += 1;
        }

        const exponentText = lexeme.slice(exponentStart, at);

        if (exponentText === '') {
            return null;
        }

        exponent = sign * Number(exponentText);
    }

    if (at !== lexeme.length) {
        return null;
    }

    return { negative, digits: integerDigits + fraction, fractionDigits: fraction.length, exponent };
}

// Integrality is decided on the digits, so 1e401 is an integer the model can name even
// though no double can hold it.
export function isIntegralToken(lexeme: string): boolean {
    const parts = splitNumberToken(lexeme);

    if (parts === null) {
        return false;
    }

    let trailingZeros = 0;

    for (let at = parts.digits.length - 1; at >= 0; at -= 1) {
        if (parts.digits[at] !== '0') {
            break;
        }

        trailingZeros += 1;
    }

    return parts.digits.length === trailingZeros || trailingZeros >= parts.fractionDigits - parts.exponent;
}

// The exact decimal integer text a token authors, or null when it is outside the range.
// The exponent is never expanded into a digit run beyond the point where the range answer
// is already known, so a hostile exponent costs nothing.
export function integerTokenText(lexeme: string, min: number, max: number): string | null {
    const parts = splitNumberToken(lexeme);

    if (parts === null || !isIntegralToken(lexeme)) {
        return null;
    }

    const scale = parts.exponent - parts.fractionDigits;

    if (scale < 0) {
        return null;
    }

    let digits = parts.digits;
    let at = 0;

    while (at < digits.length - 1 && digits[at] === '0') {
        at += 1;
    }

    digits = digits.slice(at);

    if (digits.length > 19) {
        return null;
    }

    if (scale > 19) {
        return null;
    }

    let value = BigInt(digits) * 10n ** BigInt(scale);

    if (parts.negative) {
        value = -value;
    }

    if (value < BigInt(min) || value > BigInt(max)) {
        return null;
    }

    return value.toString();
}

export function numberIntoRange(lexeme: string, min: number, max: number): number | null {
    const text = integerTokenText(lexeme, min, max);

    return text === null ? null : Number(text);
}

export function tokenIsZero(lexeme: string): boolean {
    const parts = splitNumberToken(lexeme);

    if (parts === null) {
        return false;
    }

    for (const digit of parts.digits) {
        if (digit !== '0') {
            return false;
        }
    }

    return true;
}

// A token lands on a finite IEEE-754 double or it has no value the model can hold. Rounding
// to nearest is allowed; overflow is not, and neither is underflow that turns an authored
// non-zero value into zero.
export function doubleOfNumber(lexeme: string): number | null {
    if (tokenIsZero(lexeme)) {
        return 0;
    }

    const value = Number(lexeme);

    if (!Number.isFinite(value) || value === 0) {
        return null;
    }

    return value;
}

// The raw-JSON allowance a single preserved value gets: 4096 nodes within 64 levels. The
// walk is breadth-first and stops at the first violation, so an over-budget subtree is
// never fully traversed and property names are not counted.
export function isWithinRawJsonBounds(value: DomValue): boolean {
    let nodes = 0;
    const queue: { value: DomValue; depth: number }[] = [{ value, depth: 1 }];
    let cursor = 0;

    while (cursor < queue.length) {
        const entry = queue[cursor];
        cursor += 1;
        nodes += 1;

        if (nodes > RAW_JSON_MAX_NODES || entry.depth > RAW_JSON_MAX_DEPTH) {
            return false;
        }

        if (entry.value.kind === 'object') {
            for (const child of (entry.value as DomObject).members.values()) {
                queue.push({ value: child, depth: entry.depth + 1 });
            }
        } else if (entry.value.kind === 'array') {
            for (const child of (entry.value as DomArray).items) {
                queue.push({ value: child, depth: entry.depth + 1 });
            }
        }
    }

    return true;
}
