// The strict DJSON v2 wire layer: a bounded byte pre-scan, then a DOM parse that keeps every
// numeric token as its authored lexeme. Ordinary JSON.parse/JSON.stringify cannot do this:
// 1e401, 1e-400, 9007199254740993 and 1e000000000000000000401 all have to survive load and
// save byte-for-byte, so nothing here ever routes a number through a double.

import { WireLimits, effectiveNestingDepth } from '../validation/limits';
import { CODE, Finding, classifyScan } from '../validation/diagnostics';

export interface DomObject {
    kind: 'object';
    members: Map<string, DomValue>;
}

export interface DomArray {
    kind: 'array';
    items: DomValue[];
}

export interface DomString {
    kind: 'string';
    value: string;
}

export interface DomNumber {
    kind: 'number';
    lexeme: string;
}

export interface DomBool {
    kind: 'boolean';
    value: boolean;
}

export interface DomNull {
    kind: 'null';
}

export type DomValue = DomObject | DomArray | DomString | DomNumber | DomBool | DomNull;

export interface ScanResult {
    valid: boolean;
    bytes: number;
    deepest: number;
    diagnostics: Finding[];

    /**
     * `true` only when the scan dropped at least one finding because the
     * configured `maxDiagnostics` allowance was already full. Reaching the
     * allowance is not enough to set this flag: a scan that produces exactly
     * `maxDiagnostics` findings and never tries to add another reports a
     * complete set of findings, so `truncated` stays `false`.
     */
    truncated: boolean;
}

/** Accumulator threaded through the scanner so dropped findings are visible. */
interface ScanReport {
    findings: Finding[];
    truncated: boolean;
}

/**
 * Single funnel for every scanner finding. The budget is enforced here, which
 * is what lets the scanner distinguish an exactly-full report from a report
 * where a finding had to be dropped.
 */
function pushFinding(report: ScanReport, limits: WireLimits, code: string, message: string): void {
    if (report.findings.length >= limits.maxDiagnostics) {
        report.truncated = true;
        return;
    }

    report.findings.push({ code, severity: 'error', message, path: null });
}

const NUMBER_END = 9;
const REFUSAL_START = -1;
const REFUSAL_LEADING_ZERO = -2;
const REFUSAL_FRACTION = -3;
const REFUSAL_EXPONENT = -4;

const NUMBER_REFUSAL_MESSAGE = {
    [REFUSAL_START]: 'a number begins with a character the draft does not allow.',
    [REFUSAL_LEADING_ZERO]: 'a number has a leading zero the draft does not allow.',
    [REFUSAL_FRACTION]: 'a number has no digits after its decimal point.',
    [REFUSAL_EXPONENT]: 'a number has no digits after its exponent marker.',
} as Record<number, string>;

function numberGrammarNext(unit: number, state: number): number {
    const isDigit = unit >= 0x30 && unit <= 0x39;

    switch (state) {
        case 0:
            if (isDigit) {
                return unit === 0x30 ? 2 : 3;
            }

            return unit === 0x2D ? 1 : REFUSAL_START;
        case 1:
            if (isDigit) {
                return unit === 0x30 ? 2 : 3;
            }

            return REFUSAL_START;
        case 2:
            if (isDigit) {
                return REFUSAL_LEADING_ZERO;
            }

            return unit === 0x2E ? 4 : unit === 0x65 || unit === 0x45 ? 6 : NUMBER_END;
        case 3:
            if (isDigit) {
                return 3;
            }

            return unit === 0x2E ? 4 : unit === 0x65 || unit === 0x45 ? 6 : NUMBER_END;
        case 4:
            return isDigit ? 5 : REFUSAL_FRACTION;
        case 5:
            if (isDigit) {
                return 5;
            }

            return unit === 0x65 || unit === 0x45 ? 6 : NUMBER_END;
        case 6:
            if (isDigit) {
                return 8;
            }

            return unit === 0x2B || unit === 0x2D ? 7 : REFUSAL_EXPONENT;
        case 7:
            return isDigit ? 8 : REFUSAL_EXPONENT;
        default:
            return isDigit ? 8 : NUMBER_END;
    }
}

function isNumberAcceptingState(state: number): boolean {
    return state === 2 || state === 3 || state === 5 || state === 8;
}

function hexValue(unit: number): number {
    if (unit >= 0x30 && unit <= 0x39) {
        return unit - 0x30;
    }

    if (unit >= 0x61 && unit <= 0x66) {
        return unit - 0x61 + 10;
    }

    if (unit >= 0x41 && unit <= 0x46) {
        return unit - 0x41 + 10;
    }

    return -1;
}

// ---------------------------------------------------------------------------
// Pass one: the pre-scan. Nothing is decoded and nothing is allocated per token.
// ---------------------------------------------------------------------------

export function scanWire(bytes: Uint8Array, limits: WireLimits): ScanResult {
    const found: ScanReport = { findings: [], truncated: false };
    const add = (code: string, message: string): void => {
        pushFinding(found, limits, code, message);
    };

    const byteCount = bytes.length;

    if (byteCount > limits.maxEncodedBytes) {
        add(CODE.oversized, 'the encoded JSON is larger than the configured ' + limits.maxEncodedBytes + ' byte allowance.');

        return { valid: false, bytes: byteCount, deepest: 0, diagnostics: found.findings, truncated: found.truncated };
    }

    const cursor = { index: 0, depth: 0, deepest: 0 };
    let valid = true;

    if (byteCount === 0) {
        add(CODE.syntax, 'an empty input is not a JSON document.');
        valid = false;
    }

    skipWhitespace(bytes, cursor);

    if (cursor.index < byteCount) {
        valid = parseValue(bytes, cursor, limits, found) && valid;
    }

    skipWhitespace(bytes, cursor);

    if (cursor.index < byteCount) {
        add(CODE.syntax, 'content follows the top-level JSON value, which is not a document.');
        valid = false;
    }

    return {
        valid: valid && found.findings.length === 0,
        bytes: byteCount,
        deepest: cursor.deepest,
        diagnostics: found.findings,
        truncated: found.truncated,
    };
}

function skipWhitespace(bytes: Uint8Array, cursor: { index: number; depth: number; deepest: number }): void {
    while (cursor.index < bytes.length) {
        const marker = bytes[cursor.index];

        if (marker !== 0x20 && marker !== 0x09 && marker !== 0x0a && marker !== 0x0d) {
            return;
        }

        cursor.index += 1;
    }
}

function parseValue(bytes: Uint8Array, cursor: { index: number; depth: number; deepest: number }, limits: WireLimits, found: ScanReport): boolean {
    if (cursor.index >= bytes.length) {
        pushSyntax(found, limits, 'a JSON value is missing where one is expected.');
        return false;
    }

    const marker = bytes[cursor.index];

    if (marker === 0x7b) {
        return parseContainer(bytes, cursor, limits, found, 0x7b);
    }

    if (marker === 0x5b) {
        return parseContainer(bytes, cursor, limits, found, 0x5b);
    }

    if (marker === 0x22) {
        return scanString(bytes, cursor, limits, found);
    }

    if (marker === 0x74 || marker === 0x66 || marker === 0x6e) {
        return scanLiteral(bytes, cursor, limits, found);
    }

    if (marker === 0x2d || (marker >= 0x30 && marker <= 0x39)) {
        return scanNumber(bytes, cursor, limits, found);
    }

    pushSyntax(found, limits, 'a JSON value does not begin with any token the draft allows.');
    return false;
}

function pushSyntax(found: ScanReport, limits: WireLimits, message: string): void {
    pushFinding(found, limits, CODE.syntax, message);
}

function parseContainer(bytes: Uint8Array, cursor: { index: number; depth: number; deepest: number }, limits: WireLimits, found: ScanReport, opener: number): boolean {
    const closer = opener === 0x7b ? 0x7d : 0x5d;
    const isObject = opener === 0x7b;

    cursor.depth += 1;

    const effectiveDepth = effectiveNestingDepth(limits);

    if (cursor.depth > effectiveDepth) {
        pushSyntax(found, limits, 'the JSON nests deeper than the effective allowance of ' + effectiveDepth + ' levels.');
        pushTooDeep(found, limits, effectiveDepth);
        cursor.depth -= 1;
        return false;
    }

    cursor.deepest = cursor.deepest > cursor.depth ? cursor.deepest : cursor.depth;
    cursor.index += 1;
    skipWhitespace(bytes, cursor);

    if (cursor.index < bytes.length && bytes[cursor.index] === closer) {
        cursor.index += 1;
        cursor.depth -= 1;
        return true;
    }

    while (true) {
        if (isObject) {
            if (cursor.index >= bytes.length || bytes[cursor.index] !== 0x22) {
                pushSyntax(found, limits, 'an object member name is missing or is not a quoted string.');
                cursor.depth -= 1;
                return false;
            }

            if (!scanString(bytes, cursor, limits, found)) {
                cursor.depth -= 1;
                return false;
            }

            skipWhitespace(bytes, cursor);

            if (cursor.index >= bytes.length || bytes[cursor.index] !== 0x3a) {
                pushSyntax(found, limits, 'an object member has no colon after its name.');
                cursor.depth -= 1;
                return false;
            }

            cursor.index += 1;
            skipWhitespace(bytes, cursor);
        }

        if (!parseValue(bytes, cursor, limits, found)) {
            cursor.depth -= 1;
            return false;
        }

        skipWhitespace(bytes, cursor);

        if (cursor.index < bytes.length && bytes[cursor.index] === 0x2c) {
            cursor.index += 1;
            skipWhitespace(bytes, cursor);
            continue;
        }

        if (cursor.index >= bytes.length || bytes[cursor.index] !== closer) {
            pushSyntax(found, limits, 'a container is not closed by the bracket the draft allows.');
            cursor.depth -= 1;
            return false;
        }

        cursor.index += 1;
        cursor.depth -= 1;
        return true;
    }
}

function pushTooDeep(found: ScanReport, limits: WireLimits, effectiveDepth: number): void {
    pushFinding(found, limits, CODE.tooDeep, 'the JSON nests deeper than the effective allowance of ' + effectiveDepth + ' levels.');
}

function scanString(bytes: Uint8Array, cursor: { index: number; depth: number; deepest: number }, limits: WireLimits, found: ScanReport): boolean {
    cursor.index += 1;

    while (true) {
        if (cursor.index >= bytes.length) {
            pushSyntax(found, limits, 'a string literal is not terminated.');
            return false;
        }

        const marker = bytes[cursor.index];

        if (marker === 0x22) {
            cursor.index += 1;
            return true;
        }

        if (marker === 0x5c) {
            if (!scanEscape(bytes, cursor, limits, found)) {
                return false;
            }

            continue;
        }

        if (marker < 0x20) {
            pushSyntax(found, limits, 'a string contains an unescaped control character.');
            cursor.index += 1;
            return false;
        }

        if (marker < 0x80) {
            cursor.index += 1;
            continue;
        }

        if (!scanUtf8Sequence(bytes, cursor, limits, found)) {
            return false;
        }
    }
}

function scanEscape(bytes: Uint8Array, cursor: { index: number; depth: number; deepest: number }, limits: WireLimits, found: ScanReport): boolean {
    cursor.index += 1;

    if (cursor.index >= bytes.length) {
        pushSyntax(found, limits, 'a string escape is truncated.');
        return false;
    }

    const marker = bytes[cursor.index];
    cursor.index += 1;

    if (marker === 0x22 || marker === 0x5c || marker === 0x2f || marker === 0x62 || marker === 0x66 || marker === 0x6e || marker === 0x72 || marker === 0x74) {
        return true;
    }

    if (marker !== 0x75) {
        pushSyntax(found, limits, 'a string escape uses a letter the draft does not define.');
        return false;
    }

    let code = 0;

    for (let digit = 0; digit < 4; digit += 1) {
        if (cursor.index >= bytes.length) {
            pushSyntax(found, limits, 'a unicode escape has fewer than four digits.');
            return false;
        }

        const value = hexValue(bytes[cursor.index]);

        if (value < 0) {
            pushSyntax(found, limits, 'a unicode escape uses a digit outside 0-9a-fA-F.');
            return false;
        }

        code = code * 16 + value;
        cursor.index += 1;
    }

    if (code >= 0xd800 && code <= 0xdbff) {
        return scanLowSurrogateEscape(bytes, cursor, limits, found);
    }

    if (code >= 0xdc00 && code <= 0xdfff) {
        pushInvalidUnicode(found, limits, 'a string contains a low surrogate with no high surrogate before it.');
        return false;
    }

    return true;
}

function scanLowSurrogateEscape(bytes: Uint8Array, cursor: { index: number; depth: number; deepest: number }, limits: WireLimits, found: ScanReport): boolean {
    if (cursor.index + 1 >= bytes.length || bytes[cursor.index] !== 0x5c || bytes[cursor.index + 1] !== 0x75) {
        pushInvalidUnicode(found, limits, 'a string contains a high surrogate with no low surrogate after it.');
        return false;
    }

    cursor.index += 2;
    let low = 0;

    for (let digit = 0; digit < 4; digit += 1) {
        if (cursor.index >= bytes.length) {
            pushSyntax(found, limits, 'a unicode escape is truncated.');
            return false;
        }

        const value = hexValue(bytes[cursor.index]);

        if (value < 0) {
            pushSyntax(found, limits, 'a unicode escape uses a digit outside 0-9a-fA-F.');
            return false;
        }

        low = low * 16 + value;
        cursor.index += 1;
    }

    if (low < 0xdc00 || low > 0xdfff) {
        pushInvalidUnicode(found, limits, 'a surrogate pair is not completed by a low surrogate.');
        return false;
    }

    return true;
}

function pushInvalidUnicode(found: ScanReport, limits: WireLimits, message: string): void {
    pushFinding(found, limits, CODE.invalidUnicode, message);
}

function scanUtf8Sequence(bytes: Uint8Array, cursor: { index: number; depth: number; deepest: number }, limits: WireLimits, found: ScanReport): boolean {
    const marker = bytes[cursor.index];
    let continuation = 0;
    let minimum = 0x80;
    let payloadMask = 0x1f;

    if (marker >= 0xc2 && marker <= 0xdf) {
        continuation = 1;
    } else if (marker >= 0xe0 && marker <= 0xef) {
        continuation = 2;
        minimum = 0x800;
        payloadMask = 0x0f;
    } else if (marker >= 0xf0 && marker <= 0xf4) {
        continuation = 3;
        minimum = 0x10000;
        payloadMask = 0x07;
    } else {
        pushInvalidUnicode(found, limits, 'a UTF-8 sequence is not a leading byte the encoding allows.');
        return false;
    }

    cursor.index += 1;
    let code = marker & payloadMask;

    for (let step = 0; step < continuation; step += 1) {
        if (cursor.index >= bytes.length) {
            pushInvalidUnicode(found, limits, 'a UTF-8 sequence is truncated at the end of the input.');
            return false;
        }

        const follow = bytes[cursor.index];

        if (follow < 0x80 || follow > 0xbf) {
            pushInvalidUnicode(found, limits, 'a UTF-8 sequence has a continuation byte outside the encoding\'s range.');
            return false;
        }

        code = code * 64 + (follow & 0x3f);
        cursor.index += 1;
    }

    if (code < minimum) {
        pushInvalidUnicode(found, limits, 'a UTF-8 sequence is an overlong encoding of its code point.');
        return false;
    }

    if (code >= 0xd800 && code <= 0xdfff) {
        pushInvalidUnicode(found, limits, 'a UTF-8 sequence encodes a surrogate rather than a code point.');
        return false;
    }

    if (code > 0x10ffff) {
        pushInvalidUnicode(found, limits, 'a UTF-8 sequence is beyond the last Unicode code point.');
        return false;
    }

    return true;
}

function scanLiteral(bytes: Uint8Array, cursor: { index: number; depth: number; deepest: number }, limits: WireLimits, found: ScanReport): boolean {
    const marker = bytes[cursor.index];
    const length = marker === 0x66 ? 5 : 4;

    for (let step = 0; step < length; step += 1) {
        if (cursor.index >= bytes.length || bytes[cursor.index] !== literalLetter(marker, step)) {
            pushSyntax(found, limits, 'a JSON literal does not match the spelling the draft allows.');
            return false;
        }

        cursor.index += 1;
    }

    return true;
}

function literalLetter(marker: number, step: number): number {
    if (marker === 0x74) {
        return step === 0 ? 0x74 : step === 1 ? 0x72 : step === 2 ? 0x75 : 0x65;
    }

    if (marker === 0x66) {
        return step === 0 ? 0x66 : step === 1 ? 0x61 : step === 2 ? 0x6c : step === 3 ? 0x73 : 0x65;
    }

    return step === 0 ? 0x6e : step === 1 ? 0x75 : 0x6c;
}

function scanNumber(bytes: Uint8Array, cursor: { index: number; depth: number; deepest: number }, limits: WireLimits, found: ScanReport): boolean {
    let state = 0;

    while (cursor.index < bytes.length) {
        const next = numberGrammarNext(bytes[cursor.index], state);

        if (next === NUMBER_END) {
            return true;
        }

        if (next < 0) {
            pushSyntax(found, limits, NUMBER_REFUSAL_MESSAGE[next]);
            return false;
        }

        state = next;
        cursor.index += 1;
    }

    if (!isNumberAcceptingState(state)) {
        pushSyntax(found, limits, 'a number is truncated.');
    }

    return isNumberAcceptingState(state);
}

// ---------------------------------------------------------------------------
// Pass two: build the DOM. Numbers keep their authored lexeme.
// ---------------------------------------------------------------------------

export interface ParseFailure {
    code: string;
    message: string;
}

export interface ParseOutcome {
    root: DomValue | null;
    duplicates: { name: string; path: string }[];
    failure: ParseFailure | null;
}

export function parseDom(bytes: Uint8Array, limits: WireLimits): ParseOutcome {
    const outcome: ParseOutcome = { root: null, duplicates: [], failure: null };
    const cursor = { index: 0 };
    const failure = { reported: null as ParseFailure | null };

    const report = (code: string, message: string): void => {
        if (failure.reported === null) {
            failure.reported = { code, message };
        }
    };

    skipValueWhitespace(bytes, cursor);

    const value = parseValueDom(bytes, cursor, limits, '', report, outcome.duplicates);

    if (failure.reported !== null || value === null) {
        outcome.failure = failure.reported ?? { code: CODE.syntax, message: 'a JSON value is missing where one is expected.' };
        return outcome;
    }

    skipValueWhitespace(bytes, cursor);

    if (cursor.index < bytes.length) {
        outcome.failure = { code: CODE.syntax, message: 'content follows the top-level JSON value, which is not a document.' };
        return outcome;
    }

    outcome.root = value;
    return outcome;
}

function skipValueWhitespace(bytes: Uint8Array, cursor: { index: number }): void {
    while (cursor.index < bytes.length) {
        const marker = bytes[cursor.index];

        if (marker !== 0x20 && marker !== 0x09 && marker !== 0x0a && marker !== 0x0d) {
            return;
        }

        cursor.index += 1;
    }
}

function memberPath(path: string, name: string): string {
    return path === '' ? name : path + '.' + name;
}

function elementPath(path: string, index: number): string {
    return path + '[' + index + ']';
}

function parseValueDom(bytes: Uint8Array, cursor: { index: number }, limits: WireLimits, path: string, report: (code: string, message: string) => void, duplicates: { name: string; path: string }[]): DomValue | null {
    if (cursor.index >= bytes.length) {
        report(CODE.syntax, 'a JSON value is missing where one is expected.');
        return null;
    }

    const marker = bytes[cursor.index];

    if (marker === 0x7b) {
        return parseObjectDom(bytes, cursor, limits, path, report, duplicates);
    }

    if (marker === 0x5b) {
        return parseArrayDom(bytes, cursor, limits, path, report, duplicates);
    }

    if (marker === 0x22) {
        const text = decodeStringLiteral(bytes, cursor, report);

        if (text === null) {
            return null;
        }

        return { kind: 'string', value: text };
    }

    if (marker === 0x74 || marker === 0x66 || marker === 0x6e) {
        return parseLiteralDom(bytes, cursor, report);
    }

    if (marker === 0x2d || (marker >= 0x30 && marker <= 0x39)) {
        return parseNumberDom(bytes, cursor, report);
    }

    report(CODE.syntax, 'a JSON value does not begin with any token the draft allows.');
    return null;
}

function parseObjectDom(bytes: Uint8Array, cursor: { index: number }, limits: WireLimits, path: string, report: (code: string, message: string) => void, duplicates: { name: string; path: string }[]): DomValue | null {
    const members = new Map<string, DomValue>();
    cursor.index += 1;
    skipValueWhitespace(bytes, cursor);

    if (cursor.index < bytes.length && bytes[cursor.index] === 0x7d) {
        cursor.index += 1;
        return { kind: 'object', members };
    }

    while (true) {
        if (cursor.index >= bytes.length || bytes[cursor.index] !== 0x22) {
            report(CODE.syntax, 'an object member name is missing or is not a quoted string.');
            return null;
        }

        const name = parseStringNameDom(bytes, cursor, report);

        if (name === null) {
            return null;
        }

        skipValueWhitespace(bytes, cursor);

        if (cursor.index >= bytes.length || bytes[cursor.index] !== 0x3a) {
            report(CODE.syntax, 'an object member has no colon after its name.');
            return null;
        }

        cursor.index += 1;
        skipValueWhitespace(bytes, cursor);

        const value = parseValueDom(bytes, cursor, limits, memberPath(path, name), report, duplicates);

        if (value === null) {
            return null;
        }

        if (members.has(name)) {
            duplicates.push({ name, path: memberPath(path, name) });
        } else {
            members.set(name, value);
        }

        skipValueWhitespace(bytes, cursor);

        if (cursor.index < bytes.length && bytes[cursor.index] === 0x2c) {
            cursor.index += 1;
            skipValueWhitespace(bytes, cursor);
            continue;
        }

        if (cursor.index >= bytes.length || bytes[cursor.index] !== 0x7d) {
            report(CODE.syntax, 'a container is not closed by the bracket the draft allows.');
            return null;
        }

        cursor.index += 1;
        return { kind: 'object', members };
    }
}

function parseArrayDom(bytes: Uint8Array, cursor: { index: number }, limits: WireLimits, path: string, report: (code: string, message: string) => void, duplicates: { name: string; path: string }[]): DomValue | null {
    const items: DomValue[] = [];
    cursor.index += 1;
    skipValueWhitespace(bytes, cursor);

    if (cursor.index < bytes.length && bytes[cursor.index] === 0x5d) {
        cursor.index += 1;
        return { kind: 'array', items };
    }

    while (true) {
        const value = parseValueDom(bytes, cursor, limits, elementPath(path, items.length), report, duplicates);

        if (value === null) {
            return null;
        }

        items.push(value);
        skipValueWhitespace(bytes, cursor);

        if (cursor.index < bytes.length && bytes[cursor.index] === 0x2c) {
            cursor.index += 1;
            skipValueWhitespace(bytes, cursor);
            continue;
        }

        if (cursor.index >= bytes.length || bytes[cursor.index] !== 0x5d) {
            report(CODE.syntax, 'a container is not closed by the bracket the draft allows.');
            return null;
        }

        cursor.index += 1;
        return { kind: 'array', items };
    }
}

function parseStringNameDom(bytes: Uint8Array, cursor: { index: number }, report: (code: string, message: string) => void): string | null {
    return decodeStringLiteral(bytes, cursor, report);
}

function decodeStringLiteral(bytes: Uint8Array, cursor: { index: number }, report: (code: string, message: string) => void): string | null {
    cursor.index += 1;
    let text = '';

    while (true) {
        if (cursor.index >= bytes.length) {
            report(CODE.syntax, 'a string literal is not terminated.');
            return null;
        }

        const marker = bytes[cursor.index];

        if (marker === 0x22) {
            cursor.index += 1;
            return text;
        }

        if (marker === 0x5c) {
            const escaped = decodeEscape(bytes, cursor, report);

            if (escaped === null) {
                return null;
            }

            text += escaped;
            continue;
        }

        if (marker < 0x20) {
            report(CODE.syntax, 'a string contains an unescaped control character.');
            return null;
        }

        if (marker < 0x80) {
            text += String.fromCharCode(marker);
            cursor.index += 1;
            continue;
        }

        const point = decodeUtf8Sequence(bytes, cursor, report);

        if (point < 0) {
            return null;
        }

        text += String.fromCodePoint(point);
    }
}

function decodeEscape(bytes: Uint8Array, cursor: { index: number }, report: (code: string, message: string) => void): string | null {
    cursor.index += 1;

    if (cursor.index >= bytes.length) {
        report(CODE.syntax, 'a string escape is truncated.');
        return null;
    }

    const marker = bytes[cursor.index];
    cursor.index += 1;

    if (marker === 0x22) {
        return '"';
    }

    if (marker === 0x5c) {
        return '\\';
    }

    if (marker === 0x2f) {
        return '/';
    }

    if (marker === 0x62) {
        return '\b';
    }

    if (marker === 0x66) {
        return '\f';
    }

    if (marker === 0x6e) {
        return '\n';
    }

    if (marker === 0x72) {
        return '\r';
    }

    if (marker === 0x74) {
        return '\t';
    }

    if (marker !== 0x75) {
        report(CODE.syntax, 'a string escape uses a letter the draft does not define.');
        return null;
    }

    const code = readHex4(bytes, cursor, report, 'a unicode escape has fewer than four digits.');

    if (code < 0) {
        return null;
    }

    if (code >= 0xd800 && code <= 0xdbff) {
        const low = readLowSurrogateEscape(bytes, cursor, report);

        if (low < 0) {
            report(CODE.invalidUnicode, 'a string contains a high surrogate with no low surrogate after it.');
            return null;
        }

        return String.fromCharCode(code) + String.fromCharCode(low);
    }

    if (code >= 0xdc00 && code <= 0xdfff) {
        report(CODE.invalidUnicode, 'a string contains a low surrogate with no high surrogate before it.');
        return null;
    }

    return String.fromCharCode(code);
}

function readHex4(bytes: Uint8Array, cursor: { index: number }, report: (code: string, message: string) => void, truncatedMessage: string): number {
    let code = 0;

    for (let digit = 0; digit < 4; digit += 1) {
        if (cursor.index >= bytes.length) {
            report(CODE.syntax, truncatedMessage);
            return -1;
        }

        const value = hexValue(bytes[cursor.index]);

        if (value < 0) {
            report(CODE.syntax, 'a unicode escape uses a digit outside 0-9a-fA-F.');
            return -1;
        }

        code = code * 16 + value;
        cursor.index += 1;
    }

    return code;
}

function readLowSurrogateEscape(bytes: Uint8Array, cursor: { index: number }, report: (code: string, message: string) => void): number {
    if (cursor.index + 1 >= bytes.length || bytes[cursor.index] !== 0x5c || bytes[cursor.index + 1] !== 0x75) {
        return -1;
    }

    cursor.index += 2;
    const low = readHex4(bytes, cursor, report, 'a unicode escape is truncated.');

    if (low < 0xdc00 || low > 0xdfff) {
        report(CODE.invalidUnicode, 'a surrogate pair is not completed by a low surrogate.');
        return -1;
    }

    return low;
}

function decodeUtf8Sequence(bytes: Uint8Array, cursor: { index: number }, report: (code: string, message: string) => void): number {
    const marker = bytes[cursor.index];
    let continuation = 0;
    let minimum = 0x80;
    let payloadMask = 0x1f;

    if (marker >= 0xc2 && marker <= 0xdf) {
        continuation = 1;
    } else if (marker >= 0xe0 && marker <= 0xef) {
        continuation = 2;
        minimum = 0x800;
        payloadMask = 0x0f;
    } else if (marker >= 0xf0 && marker <= 0xf4) {
        continuation = 3;
        minimum = 0x10000;
        payloadMask = 0x07;
    } else {
        report(CODE.invalidUnicode, 'a UTF-8 sequence is not a leading byte the encoding allows.');
        return -1;
    }

    cursor.index += 1;
    let code = marker & payloadMask;

    for (let step = 0; step < continuation; step += 1) {
        if (cursor.index >= bytes.length) {
            report(CODE.invalidUnicode, 'a UTF-8 sequence is truncated at the end of the input.');
            return -1;
        }

        const follow = bytes[cursor.index];

        if (follow < 0x80 || follow > 0xbf) {
            report(CODE.invalidUnicode, 'a UTF-8 sequence has a continuation byte outside the encoding\'s range.');
            return -1;
        }

        code = code * 64 + (follow & 0x3f);
        cursor.index += 1;
    }

    if (code < minimum) {
        report(CODE.invalidUnicode, 'a UTF-8 sequence is an overlong encoding of its code point.');
        return -1;
    }

    if (code >= 0xd800 && code <= 0xdfff) {
        report(CODE.invalidUnicode, 'a UTF-8 sequence encodes a surrogate rather than a code point.');
        return -1;
    }

    if (code > 0x10ffff) {
        report(CODE.invalidUnicode, 'a UTF-8 sequence is beyond the last Unicode code point.');
        return -1;
    }

    return code;
}

function parseLiteralDom(bytes: Uint8Array, cursor: { index: number }, report: (code: string, message: string) => void): DomValue | null {
    const marker = bytes[cursor.index];
    const length = marker === 0x66 ? 5 : 4;

    for (let step = 0; step < length; step += 1) {
        if (cursor.index >= bytes.length || bytes[cursor.index] !== literalLetter(marker, step)) {
            report(CODE.syntax, 'a JSON literal does not match the spelling the draft allows.');
            return null;
        }

        cursor.index += 1;
    }

    if (marker === 0x74) {
        return { kind: 'boolean', value: true };
    }

    if (marker === 0x66) {
        return { kind: 'boolean', value: false };
    }

    return { kind: 'null' };
}

function parseNumberDom(bytes: Uint8Array, cursor: { index: number }, report: (code: string, message: string) => void): DomValue | null {
    const start = cursor.index;
    let state = 0;

    while (cursor.index < bytes.length) {
        const next = numberGrammarNext(bytes[cursor.index], state);

        if (next === NUMBER_END) {
            break;
        }

        if (next < 0) {
            report(CODE.syntax, NUMBER_REFUSAL_MESSAGE[next]);
            return null;
        }

        state = next;
        cursor.index += 1;
    }

    if (cursor.index >= bytes.length && !isNumberAcceptingState(state)) {
        report(CODE.syntax, 'a number is truncated.');
        return null;
    }

    let lexeme = '';

    for (let at = start; at < cursor.index; at += 1) {
        lexeme += String.fromCharCode(bytes[at]);
    }

    return { kind: 'number', lexeme };
}
