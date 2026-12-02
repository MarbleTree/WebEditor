// Canonical DJSON v2 writer. The output is compact, single-line and member-ordered:
// the same model always produces the same bytes, so a document can be written, read back
// and written again with byte-identical results. Original whitespace is not reproduced -
// the contract requires canonical output, not the source's formatting.
//
// The model is validated before anything is emitted: an invalid model is refused rather
// than written out as a document that would read back differently.

import { Finding, SEVERITY_ERROR, boundedKey, boundedPath } from '../validation/diagnostics';
import { ModelLimits, WireLimits, defaultWireLimits, effectiveNestingDepth, rejectInvalidModelSettings } from '../validation/limits';
import { validateDocument } from '../validation/validator';
import { DomValue, DomObject, DomArray, DomString, DomNumber, DomBool, DomNull } from './wire';

import {
    DocumentModel,
    SectionModel,
    BlockModel,
    InlineItemModel,
    MarkModel,
    ListItemModel,
    TableRowModel,
    TableColumnModel,
    TableCellModel,
    ParagraphFormatModel,
    ParagraphIndentModel,
    ParagraphSpacingModel,
    TableFormatModel,
    TablePaddingModel,
    TableBordersModel,
    TableBorderModel,
    TableLookModel,
    ListFormatModel,
    BlockLayoutModel,
    ImagePlacementModel,
    ImageSizeModel,
    ImageCropModel,
    ImageAnchorModel,
    StylesCatalogModel,
    StyleDefaultsModel,
    StyleDefinitionModel,
    StyleConditionsModel,
    StyleConditionModel,
    NumberingDefinitionModel,
    NumberingLevelModel,
    NumberingInstanceModel,
    ResourceDescriptorModel,
    ImageResourceModel,
    FontResourceModel,
    FileResourceModel,
    ResourceSourceModel,
    MetaModel,
    MetaEntry,
    SettingsModel,
    ExtensionDeclaration,
    ExtensionPayload,
    ExtensionMap,
    UnknownBag,
    LengthValue,
    ColorValue,
    StyleNumberingModel,
} from '../model/kinds';

const WRITE_REFUSED = 'json.writeRefused';
const OUTPUT_OVERSIZED = 'json.outputOversized';
const TOO_DEEP = 'json.tooDeep';
const DUPLICATE_MEMBER = 'json.duplicateMember';
const INVALID_UNICODE = 'json.invalidUnicode';

// ---------------------------------------------------------------------------
// The output buffer and its guards.

export class WriteContext {
    chunks: string[];
    length: number;
    bytes: number;
    depth: number;
    maxDepth: number;
    limits: ModelLimits;
    wire: WireLimits;
    failures: Finding[];
    memberStack: Set<string>[];
    outputOversizedReported: boolean;
    tooDeepReported: boolean;
    truncated: boolean;

    constructor(limits: ModelLimits, wire: WireLimits) {
        this.chunks = [];
        this.length = 0;
        this.bytes = 0;
        this.depth = 0;
        this.maxDepth = 0;
        this.limits = limits;
        this.wire = wire;
        this.failures = [];
        this.memberStack = [];
        this.outputOversizedReported = false;
        this.tooDeepReported = false;
        this.truncated = false;
    }

    // WE-M1.2 (R1-F02): refusals are charged to the same diagnostic budget every other stage
    // honours. A finding that cannot be retained is recorded as truncation rather than dropped,
    // and truncation refuses the write, so a budget can never let invalid content through.
    note(code: string, message: string, path: string): void {
        if (this.failures.length >= this.wire.maxDiagnostics) {
            this.truncated = true;
            return;
        }

        this.failures.push({ code, severity: SEVERITY_ERROR, message, path: boundedKey(path) });
    }

    // The encoded-output allowance is charged while the document is generated, so an oversized
    // document is refused before its remaining content is accumulated and no partial JSON is ever
    // returned as success.
    noteOutputOversized(): void {
        if (this.outputOversizedReported) {
            return;
        }

        this.outputOversizedReported = true;
        this.note(OUTPUT_OVERSIZED, 'the canonical encoding of this document is larger than the configured limit of ' + this.wire.maxEncodedBytes + ' bytes.', '');
    }

    noteTooDeep(): void {
        if (this.tooDeepReported) {
            return;
        }

        this.tooDeepReported = true;
        this.note(TOO_DEEP, 'the canonical encoding of this document nests deeper than the configured budget of ' + effectiveNestingDepth(this.wire) + ' levels.', '');
    }

    // True when the write can still continue; every emission checks this so a refused
    // write stops early instead of producing a partial document.
    get canContinue(): boolean {
        return this.failures.length === 0;
    }

    openObject(): void {
        this.push('{');
        this.memberStack.push(new Set<string>());
        this.enter();
    }

    closeObject(): void {
        this.memberStack.pop();
        this.push('}');
        this.leave();
    }

    openArray(): void {
        this.push('[');
        this.enter();
    }

    closeArray(): void {
        this.push(']');
        this.leave();
    }

    enter(): void {
        this.depth += 1;

        if (this.depth > this.maxDepth) {
            this.maxDepth = this.depth;
        }
    }

    leave(): void {
        this.depth -= 1;
    }

    push(text: string): void {
        if (this.failures.length > 0) {
            return;
        }

        const added = utf8Length(text);

        if (this.bytes > this.wire.maxEncodedBytes - added) {
            this.noteOutputOversized();
            return;
        }

        this.chunks.push(text);
        this.length += text.length;
        this.bytes += added;
    }

    // A member name is written once per object; a model that would write the same name
    // twice is refused rather than silently reduced to one value. The name is quoted the
    // same way a preserved property name is, so both share one code path.
    member(name: string, path: string): boolean {
        if (this.memberStack.length === 0) {
            return true;
        }

        const seen = this.memberStack[this.memberStack.length - 1];

        if (seen.has(name)) {
            this.note(DUPLICATE_MEMBER, 'the member ' + boundedKey(name) + ' would be written twice by this model, so one value would overwrite the other; the document is refused rather than reduced.', path);

            return false;
        }

        seen.add(name);

        const quoted = quoteString(name);

        if (quoted === null) {
            this.note(INVALID_UNICODE, 'the member name at ' + boundedKey(path) + ' holds a lone surrogate, which no JSON encoding can carry.', path);

            return false;
        }

        this.push((seen.size > 1 ? ',' : '') + quoted + ':');

        return true;
    }

    append(text: string): void {
        this.push(text);
    }

    appendQuoted(value: string, path: string): boolean {
        const text = quoteString(value);

        if (text === null) {
            this.note(INVALID_UNICODE, 'the text at ' + boundedKey(path) + ' holds a lone surrogate, which no JSON encoding can carry.', path);

            return false;
        }

        this.push(text);

        return true;
    }

    appendNumber(value: number, path: string): boolean {
        if (!Number.isFinite(value)) {
            this.note('json.nonFiniteNumber', 'the number at ' + (boundedPath(path) ?? path) + ' is not finite and has no JSON form.', path);

            return false;
        }

        this.push(numberText(value));

        return true;
    }
}

function quoteString(value: string): string | null {
    let out = '"';

    for (let index = 0; index < value.length; index += 1) {
        const code = value.charCodeAt(index);

        if (code >= 0xd800 && code <= 0xdbff) {
            const next = index + 1 < value.length ? value.charCodeAt(index + 1) : 0;

            if (next < 0xdc00 || next > 0xdfff) {
                return null;
            }

            out += value[index] + value[index + 1];
            index += 1;

            continue;
        }

        if (code >= 0xdc00 && code <= 0xdfff) {
            return null;
        }

        if (code === 0x22) {
            out += '\\"';
        } else if (code === 0x5c) {
            out += '\\\\';
        } else if (code === 0x08) {
            out += '\\b';
        } else if (code === 0x0c) {
            out += '\\f';
        } else if (code === 0x0a) {
            out += '\\n';
        } else if (code === 0x0d) {
            out += '\\r';
        } else if (code === 0x09) {
            out += '\\t';
        } else if (code < 0x20) {
            out += '\\u' + code.toString(16).padStart(4, '0');
        } else {
            out += value[index];
        }
    }

    return out + '"';
}

// A modelled double is written with the shortest text that reads back the same value;
// a preserved number keeps the exact lexeme the document authored.
function numberText(value: number): string {
    if (Number.isInteger(value) && Number.isSafeInteger(value)) {
        return value.toString();
    }

    return String(value);
}

function integerText(value: number): string {
    return Math.trunc(value).toString();
}

// The encoded size the writer produced, counted in UTF-8 bytes rather than code units.
function utf8Length(text: string): number {
    let bytes = 0;

    for (let index = 0; index < text.length; index += 1) {
        const code = text.charCodeAt(index);

        if (code < 0x80) {
            bytes += 1;
        } else if (code < 0x800) {
            bytes += 2;
        } else if (code >= 0xd800 && code <= 0xdbff && index + 1 < text.length) {
            bytes += 4;
            index += 1;
        } else {
            bytes += 3;
        }
    }

    return bytes;
}

// ---------------------------------------------------------------------------
// Preserved content: written back exactly as it was authored.

// Preserved payloads are authored JSON, so their shape is not bounded by the model types. The
// walk carries the ancestors of the current node: a repeated object on the current path is a
// cycle in a hand-built model, and the nesting is capped at the configured wire depth. Either
// fault refuses the write instead of recursing until the stack is exhausted.
function writeDomValue(context: WriteContext, value: DomValue, path: string): boolean {
    return writeDomValueGuarded(context, value, path, []);
}

function writeDomValueGuarded(context: WriteContext, value: DomValue, path: string, ancestors: DomValue[]): boolean {
    if (ancestors.length >= effectiveNestingDepth(context.wire)) {
        context.noteTooDeep();

        return false;
    }

    for (const ancestor of ancestors) {
        if (ancestor === value) {
            context.note(WRITE_REFUSED, 'the preserved value at ' + boundedKey(path) + ' repeats a container already on its own path, so no finite JSON can carry it; the model is refused rather than emitted.', path);

            return false;
        }
    }

    const nested = ancestors.concat([value]);

    if (value.kind === 'string') {
        return context.appendQuoted((value as DomString).value, path);
    }

    if (value.kind === 'number') {
        context.push((value as DomNumber).lexeme);

        return true;
    }

    if (value.kind === 'boolean') {
        context.push((value as DomBool).value ? 'true' : 'false');

        return true;
    }

    if (value.kind === 'null') {
        context.push('null');

        return true;
    }

    if (value.kind === 'array') {
        context.openArray();

        const items = (value as DomArray).items;

        for (let index = 0; index < items.length; index += 1) {
            if (index > 0) {
                context.push(',');
            }

            if (!writeDomValueGuarded(context, items[index], path + '[' + index + ']', nested)) {
                return false;
            }
        }

        context.closeArray();

        return true;
    }

    if (value.kind === 'object') {
        context.openObject();

        for (const entry of (value as DomObject).members) {
            if (!context.member(entry[0], path + '.' + entry[0])) {
                return false;
            }

            if (!writeDomValueGuarded(context, entry[1], path + '.' + entry[0], nested)) {
                return false;
            }
        }

        context.closeObject();

        return true;
    }

    context.push('null');

    return true;
}

// ---------------------------------------------------------------------------
// Modelled values.

// A length on the wire is a JSON number of points or a percentage string; the unit tag the model keeps
// never reaches the wire, which is what keeps the two units apart without a spelling for each.
function writeLength(context: WriteContext, length: LengthValue | null, path: string): boolean {
    if (length === null) {
        return true;
    }

    if (length.unit === 'percent') {
        if (!Number.isFinite(length.value)) {
            context.note('json.nonFiniteNumber', 'the percentage length at ' + (boundedPath(path) ?? path) + ' is not finite.', path);

            return false;
        }

        return context.appendQuoted(numberText(length.value) + '%', path);
    }

    if (length.unit !== 'pt') {
        context.note(WRITE_REFUSED, 'the length at ' + (boundedPath(path) ?? path) + ' carries the unit ' + boundedKey(length.unit) + ', which the approved draft does not give a wire form.', path);

        return false;
    }

    return context.appendNumber(length.value, path);
}

function writeColor(context: WriteContext, color: ColorValue | null, path: string): boolean {
    if (color === null) {
        return true;
    }

    if (color.kind === 'auto') {
        context.append('"auto"');

        return true;
    }

    if (color.kind === 'hex') {
        return context.appendQuoted('#' + color.hex, path);
    }

    if (color.kind !== 'theme') {
        context.note(WRITE_REFUSED, 'the colour at ' + (boundedPath(path) ?? path) + ' carries the kind ' + boundedKey(color.kind) + ', which has no wire form.', path);

        return false;
    }

    context.openObject();

    if (!context.member('theme', path + '.theme') || !context.appendQuoted(color.theme, path + '.theme')) {
        return false;
    }

    if (color.tint !== 1) {
        if (!context.member('tint', path + '.tint')) {
            return false;
        }

        if (!context.appendNumber(color.tint, path + '.tint')) {
            return false;
        }
    }

    context.closeObject();

    return true;
}

function writeStrings(context: WriteContext, values: string[], path: string): boolean {
    context.openArray();

    for (let index = 0; index < values.length; index += 1) {
        if (index > 0) {
            context.push(',');
        }

        if (!context.appendQuoted(values[index], path + '[' + index + ']')) {
            return false;
        }
    }

    context.closeArray();

    return true;
}

// ---------------------------------------------------------------------------
// Extension carriers and unknown bags.

function writeUnknownBag(context: WriteContext, unknown: UnknownBag, path: string): boolean {
    if (unknown === null) {
        return true;
    }

    for (const entry of unknown) {
        if (!context.member(entry[0], path + '.' + entry[0])) {
            return false;
        }

        if (!writeDomValue(context, entry[1], path + '.' + entry[0])) {
            return false;
        }
    }

    return true;
}

function writeCarriers(context: WriteContext, x: ExtensionMap, path: string): boolean {
    if (x === null || x.size === 0) {
        return true;
    }

    if (!context.member('x', path + '.x')) {
        return false;
    }

    context.openObject();

    for (const entry of x) {
        if (!context.member(entry[0], path + '.x.' + entry[0])) {
            return false;
        }

        if (!writeExtensionPayload(context, entry[1], path + '.x.' + entry[0])) {
            return false;
        }
    }

    context.closeObject();

    return true;
}

function writeExtensionPayload(context: WriteContext, payload: ExtensionPayload, path: string): boolean {
    context.openObject();

    if (payload.xml.length > 0) {
        if (!context.member('xml', path + '.xml') || !context.appendQuoted(payload.xml, path + '.xml')) {
            return false;
        }
    }

    if (payload.json !== null) {
        if (!context.member('json', path + '.json')) {
            return false;
        }

        if (!writeDomValue(context, payload.json, path + '.json')) {
            return false;
        }
    }

    if (payload.resourceId.length > 0) {
        if (!context.member('resourceId', path + '.resourceId') || !context.appendQuoted(payload.resourceId, path + '.resourceId')) {
            return false;
        }
    }

    if (payload.modelHash.length > 0) {
        if (!context.member('modelHash', path + '.modelHash') || !context.appendQuoted(payload.modelHash, path + '.modelHash')) {
            return false;
        }
    }

    writeUnknownBag(context, payload.unknown, path);
    context.closeObject();

    return true;
}

// ---------------------------------------------------------------------------
// Marks, inline items and blocks.

function writeMark(context: WriteContext, mark: MarkModel, path: string): boolean {
    context.openObject();

    if (!context.member('type', path + '.type') || !context.appendQuoted(mark.type, path + '.type')) {
        return false;
    }

    if (mark.style.length > 0) {
        if (!context.member('style', path + '.style') || !context.appendQuoted(mark.style, path + '.style')) {
            return false;
        }
    }

    if (mark.double) {
        if (!context.member('double', path + '.double')) {
            return false;
        }

        context.append('true');
    }

    if (mark.href.length > 0) {
        if (!context.member('href', path + '.href') || !context.appendQuoted(mark.href, path + '.href')) {
            return false;
        }
    }

    if (mark.title.length > 0) {
        if (!context.member('title', path + '.title') || !context.appendQuoted(mark.title, path + '.title')) {
            return false;
        }
    }

    if (mark.target.length > 0) {
        if (!context.member('target', path + '.target') || !context.appendQuoted(mark.target, path + '.target')) {
            return false;
        }
    }

    if (mark.value !== null) {
        if (!context.member('value', path + '.value')) {
            return false;
        }

        if (!writeColor(context, mark.value, path + '.value')) {
            return false;
        }
    }

    if (mark.styleId !== null) {
        if (!context.member('styleId', path + '.styleId') || !context.appendQuoted(mark.styleId, path + '.styleId')) {
            return false;
        }
    }

    if (mark.description.length > 0) {
        if (!context.member('description', path + '.description') || !context.appendQuoted(mark.description, path + '.description')) {
            return false;
        }
    }

    if (!writeCarriers(context, mark.x, path)) {
        return false;
    }

    writeUnknownBag(context, mark.unknown, path);
    context.closeObject();

    return true;
}

function writeMarks(context: WriteContext, marks: MarkModel[], path: string): boolean {
    context.openArray();

    for (let index = 0; index < marks.length; index += 1) {
        if (index > 0) {
            context.push(',');
        }

        if (!writeMark(context, marks[index], path + '[' + index + ']')) {
            return false;
        }
    }

    context.closeArray();

    return true;
}

function writeParagraphFormat(context: WriteContext, format: ParagraphFormatModel, path: string): boolean {
    context.openObject();

    if (format.align.length > 0) {
        if (!context.member('align', path + '.align') || !context.appendQuoted(format.align, path + '.align')) {
            return false;
        }
    }

    if (format.indent !== null) {
        if (!context.member('indent', path + '.indent')) {
            return false;
        }

        if (!writeIndent(context, format.indent, path + '.indent')) {
            return false;
        }
    }

    if (format.spacing !== null) {
        if (!context.member('spacing', path + '.spacing')) {
            return false;
        }

        if (!writeSpacing(context, format.spacing, path + '.spacing')) {
            return false;
        }
    }

    if (format.keepNext !== null) {
        if (!context.member('keepNext', path + '.keepNext')) {
            return false;
        }

        context.append(format.keepNext ? 'true' : 'false');
    }

    if (format.keepLines !== null) {
        if (!context.member('keepLines', path + '.keepLines')) {
            return false;
        }

        context.append(format.keepLines ? 'true' : 'false');
    }

    if (format.pageBreakBefore !== null) {
        if (!context.member('pageBreakBefore', path + '.pageBreakBefore')) {
            return false;
        }

        context.append(format.pageBreakBefore ? 'true' : 'false');
    }

    if (format.outlineLevel !== 0) {
        if (!context.member('outlineLevel', path + '.outlineLevel')) {
            return false;
        }

        context.append(integerText(format.outlineLevel));
    }

    if (format.direction.length > 0) {
        if (!context.member('direction', path + '.direction') || !context.appendQuoted(format.direction, path + '.direction')) {
            return false;
        }
    }

    if (format.numbering !== null) {
        if (!context.member('numbering', path + '.numbering')) {
            return false;
        }

        context.openObject();

        if (!context.member('numberingId', path + '.numbering.numberingId') || !context.appendQuoted(format.numbering.numberingId, path + '.numbering.numberingId')) {
            return false;
        }

        if (format.numbering.level !== 0) {
            if (!context.member('level', path + '.numbering.level')) {
                return false;
            }

            context.append(integerText(format.numbering.level));
        }

        context.closeObject();
    }

    context.closeObject();

    return true;
}

function writeIndent(context: WriteContext, indent: ParagraphIndentModel, path: string): boolean {
    context.openObject();

    const fields: { name: string; value: LengthValue | null }[] = [
        { name: 'left', value: indent.left },
        { name: 'right', value: indent.right },
        { name: 'firstLine', value: indent.firstLine },
        { name: 'hanging', value: indent.hanging },
    ];

    for (const field of fields) {
        if (field.value === null) {
            continue;
        }

        if (!context.member(field.name, path + '.' + field.name)) {
            return false;
        }

        if (!writeLength(context, field.value, path + '.' + field.name)) {
            return false;
        }
    }

    context.closeObject();

    return true;
}

function writeSpacing(context: WriteContext, spacing: ParagraphSpacingModel, path: string): boolean {
    context.openObject();

    const lengths: { name: string; value: LengthValue | null }[] = [
        { name: 'before', value: spacing.before },
        { name: 'after', value: spacing.after },
    ];

    for (const field of lengths) {
        if (field.value === null) {
            continue;
        }

        if (!context.member(field.name, path + '.' + field.name)) {
            return false;
        }

        if (!writeLength(context, field.value, path + '.' + field.name)) {
            return false;
        }
    }

    if (spacing.line !== null) {
        if (!context.member('line', path + '.line')) {
            return false;
        }

        context.append(numberText(spacing.line));
    }

    if (spacing.lineRule.length > 0) {
        if (!context.member('lineRule', path + '.lineRule') || !context.appendQuoted(spacing.lineRule, path + '.lineRule')) {
            return false;
        }
    }

    if (spacing.beforeAuto !== null) {
        if (!context.member('beforeAuto', path + '.beforeAuto')) {
            return false;
        }

        context.append(spacing.beforeAuto ? 'true' : 'false');
    }

    if (spacing.afterAuto !== null) {
        if (!context.member('afterAuto', path + '.afterAuto')) {
            return false;
        }

        context.append(spacing.afterAuto ? 'true' : 'false');
    }

    context.closeObject();

    return true;
}

function writeTablePadding(context: WriteContext, padding: TablePaddingModel, path: string): boolean {
    context.openObject();

    const fields: { name: string; value: LengthValue | null }[] = [
        { name: 'all', value: padding.all },
        { name: 'top', value: padding.top },
        { name: 'right', value: padding.right },
        { name: 'bottom', value: padding.bottom },
        { name: 'left', value: padding.left },
    ];

    for (const field of fields) {
        if (field.value === null) {
            continue;
        }

        if (!context.member(field.name, path + '.' + field.name)) {
            return false;
        }

        if (!writeLength(context, field.value, path + '.' + field.name)) {
            return false;
        }
    }

    context.closeObject();

    return true;
}

function writeTableBorder(context: WriteContext, border: TableBorderModel, path: string): boolean {
    context.openObject();

    if (border.style.length > 0) {
        if (!context.member('style', path + '.style') || !context.appendQuoted(border.style, path + '.style')) {
            return false;
        }
    }

    if (border.width !== null) {
        if (!context.member('width', path + '.width')) {
            return false;
        }

        if (!writeLength(context, border.width, path + '.width')) {
            return false;
        }
    }

    if (border.color !== null) {
        if (!context.member('color', path + '.color')) {
            return false;
        }

        if (!writeColor(context, border.color, path + '.color')) {
            return false;
        }
    }

    context.closeObject();

    return true;
}

function writeTableBorders(context: WriteContext, borders: TableBordersModel, path: string): boolean {
    context.openObject();

    const sides: { name: string; border: TableBorderModel | null }[] = [
        { name: 'top', border: borders.top },
        { name: 'right', border: borders.right },
        { name: 'bottom', border: borders.bottom },
        { name: 'left', border: borders.left },
        { name: 'insideH', border: borders.insideH },
        { name: 'insideV', border: borders.insideV },
        { name: 'all', border: borders.all },
    ];

    for (const side of sides) {
        if (side.border === null) {
            continue;
        }

        if (!context.member(side.name, path + '.' + side.name)) {
            return false;
        }

        if (!writeTableBorder(context, side.border, path + '.' + side.name)) {
            return false;
        }
    }

    context.closeObject();

    return true;
}

function writeTableLook(context: WriteContext, look: TableLookModel, path: string): boolean {
    context.openObject();

    const flags: { name: string; value: boolean | null }[] = [
        { name: 'firstRow', value: look.firstRow },
        { name: 'lastRow', value: look.lastRow },
        { name: 'firstColumn', value: look.firstColumn },
        { name: 'lastColumn', value: look.lastColumn },
        { name: 'bandedRows', value: look.bandedRows },
        { name: 'bandedColumns', value: look.bandedColumns },
        { name: 'topLeft', value: look.topLeft },
        { name: 'topRight', value: look.topRight },
        { name: 'bottomLeft', value: look.bottomLeft },
        { name: 'bottomRight', value: look.bottomRight },
    ];

    for (const flag of flags) {
        if (flag.value === null) {
            continue;
        }

        if (!context.member(flag.name, path + '.' + flag.name)) {
            return false;
        }

        context.append(flag.value ? 'true' : 'false');
    }

    context.closeObject();

    return true;
}

function writeTableFormat(context: WriteContext, format: TableFormatModel, path: string): boolean {
    context.openObject();

    if (format.cellPadding !== null) {
        if (!context.member('cellPadding', path + '.cellPadding')) {
            return false;
        }

        if (!writeTablePadding(context, format.cellPadding, path + '.cellPadding')) {
            return false;
        }
    }

    if (format.borders !== null) {
        if (!context.member('borders', path + '.borders')) {
            return false;
        }

        if (!writeTableBorders(context, format.borders, path + '.borders')) {
            return false;
        }
    }

    if (format.cellSpacing !== null) {
        if (!context.member('cellSpacing', path + '.cellSpacing')) {
            return false;
        }

        if (!writeLength(context, format.cellSpacing, path + '.cellSpacing')) {
            return false;
        }
    }

    if (format.look !== null) {
        if (!context.member('look', path + '.look')) {
            return false;
        }

        if (!writeTableLook(context, format.look, path + '.look')) {
            return false;
        }
    }

    if (format.direction.length > 0) {
        if (!context.member('direction', path + '.direction') || !context.appendQuoted(format.direction, path + '.direction')) {
            return false;
        }
    }

    if (format.tableLayout.length > 0) {
        if (!context.member('tableLayout', path + '.tableLayout') || !context.appendQuoted(format.tableLayout, path + '.tableLayout')) {
            return false;
        }
    }

    context.closeObject();

    return true;
}

function writeListFormat(context: WriteContext, format: ListFormatModel, path: string): boolean {
    context.openObject();

    if (format.numberFormat.length > 0) {
        if (!context.member('numberFormat', path + '.numberFormat') || !context.appendQuoted(format.numberFormat, path + '.numberFormat')) {
            return false;
        }
    }

    context.closeObject();

    return true;
}

function writeBlockLayout(context: WriteContext, layout: BlockLayoutModel, path: string): boolean {
    context.openObject();

    if (layout.width !== null) {
        if (!context.member('width', path + '.width')) {
            return false;
        }

        if (!writeLength(context, layout.width, path + '.width')) {
            return false;
        }
    }

    if (layout.height !== null) {
        if (!context.member('height', path + '.height')) {
            return false;
        }

        if (!writeLength(context, layout.height, path + '.height')) {
            return false;
        }
    }

    if (layout.align.length > 0) {
        if (!context.member('align', path + '.align') || !context.appendQuoted(layout.align, path + '.align')) {
            return false;
        }
    }

    if (layout.margin !== null) {
        if (!context.member('margin', path + '.margin')) {
            return false;
        }

        if (!writeLength(context, layout.margin, path + '.margin')) {
            return false;
        }
    }

    if (layout.display.length > 0) {
        if (!context.member('display', path + '.display') || !context.appendQuoted(layout.display, path + '.display')) {
            return false;
        }
    }

    context.closeObject();

    return true;
}

function writeImagePlacementMembers(context: WriteContext, placement: ImagePlacementModel, path: string): boolean {
    if (placement.resourceId.length > 0) {
        if (!context.member('resourceId', path + '.resourceId') || !context.appendQuoted(placement.resourceId, path + '.resourceId')) {
            return false;
        }
    }

    if (placement.alt.length > 0) {
        if (!context.member('alt', path + '.alt') || !context.appendQuoted(placement.alt, path + '.alt')) {
            return false;
        }
    }

    if (placement.title.length > 0) {
        if (!context.member('title', path + '.title') || !context.appendQuoted(placement.title, path + '.title')) {
            return false;
        }
    }

    if (placement.decorative) {
        if (!context.member('decorative', path + '.decorative')) {
            return false;
        }

        context.append('true');
    }

    if (placement.behindText) {
        if (!context.member('behindText', path + '.behindText')) {
            return false;
        }

        context.append('true');
    }

    if (placement.flip.length > 0) {
        if (!context.member('flip', path + '.flip') || !context.appendQuoted(placement.flip, path + '.flip')) {
            return false;
        }
    }

    if (placement.wrap.length > 0) {
        if (!context.member('wrap', path + '.wrap') || !context.appendQuoted(placement.wrap, path + '.wrap')) {
            return false;
        }
    }

    if (placement.rotation !== 0) {
        if (!context.member('rotation', path + '.rotation')) {
            return false;
        }

        context.append(integerText(placement.rotation));
    }

    if (placement.size !== null) {
        if (!context.member('size', path + '.size')) {
            return false;
        }

        if (!writeImageSize(context, placement.size, path + '.size')) {
            return false;
        }
    }

    if (placement.crop !== null) {
        if (!context.member('crop', path + '.crop')) {
            return false;
        }

        if (!writeImageCrop(context, placement.crop, path + '.crop')) {
            return false;
        }
    }

    if (placement.anchor !== null) {
        if (!context.member('anchor', path + '.anchor')) {
            return false;
        }

        if (!writeImageAnchor(context, placement.anchor, path + '.anchor')) {
            return false;
        }
    }

    if (placement.border !== null) {
        if (!context.member('border', path + '.border')) {
            return false;
        }

        if (!writeTableBorder(context, placement.border, path + '.border')) {
            return false;
        }
    }

    if (placement.href.length > 0) {
        if (!context.member('link', path + '.link') || !context.appendQuoted(placement.href, path + '.link')) {
            return false;
        }
    }

    return writeCarriers(context, null, path) && writeUnknownBag(context, placement.unknown, path);
}

function writeImageSize(context: WriteContext, size: ImageSizeModel, path: string): boolean {
    context.openObject();

    const fields: { name: string; value: LengthValue | null }[] = [
        { name: 'width', value: size.width },
        { name: 'height', value: size.height },
    ];

    for (const field of fields) {
        if (field.value === null) {
            continue;
        }

        if (!context.member(field.name, path + '.' + field.name)) {
            return false;
        }

        if (!writeLength(context, field.value, path + '.' + field.name)) {
            return false;
        }
    }

    context.closeObject();

    return true;
}

function writeImageCrop(context: WriteContext, crop: ImageCropModel, path: string): boolean {
    context.openObject();

    const fields: { name: string; value: LengthValue | null }[] = [
        { name: 'left', value: crop.left },
        { name: 'top', value: crop.top },
        { name: 'right', value: crop.right },
        { name: 'bottom', value: crop.bottom },
    ];

    for (const field of fields) {
        if (field.value === null) {
            continue;
        }

        if (!context.member(field.name, path + '.' + field.name)) {
            return false;
        }

        if (!writeLength(context, field.value, path + '.' + field.name)) {
            return false;
        }
    }

    context.closeObject();

    return true;
}

function writeImageAnchor(context: WriteContext, anchor: ImageAnchorModel, path: string): boolean {
    context.openObject();

    if (anchor.to.length > 0) {
        if (!context.member('to', path + '.to') || !context.appendQuoted(anchor.to, path + '.to')) {
            return false;
        }
    }

    if (anchor.hAlign.length > 0) {
        if (!context.member('hAlign', path + '.hAlign') || !context.appendQuoted(anchor.hAlign, path + '.hAlign')) {
            return false;
        }
    }

    if (anchor.vAlign.length > 0) {
        if (!context.member('vAlign', path + '.vAlign') || !context.appendQuoted(anchor.vAlign, path + '.vAlign')) {
            return false;
        }
    }

    const fields: { name: string; value: LengthValue | null }[] = [
        { name: 'x', value: anchor.x },
        { name: 'y', value: anchor.y },
    ];

    for (const field of fields) {
        if (field.value === null) {
            continue;
        }

        if (!context.member(field.name, path + '.' + field.name)) {
            return false;
        }

        if (!writeLength(context, field.value, path + '.' + field.name)) {
            return false;
        }
    }

    context.closeObject();

    return true;
}

function writeInlineItem(context: WriteContext, item: InlineItemModel, path: string): boolean {
    context.openObject();

    if (!context.member('type', path + '.type') || !context.appendQuoted(item.type, path + '.type')) {
        return false;
    }

    if (item.text.length > 0) {
        if (!context.member('text', path + '.text') || !context.appendQuoted(item.text, path + '.text')) {
            return false;
        }
    }

    if (item.kind.length > 0) {
        if (!context.member('kind', path + '.kind') || !context.appendQuoted(item.kind, path + '.kind')) {
            return false;
        }
    }

    if (item.clear.length > 0) {
        if (!context.member('clear', path + '.clear') || !context.appendQuoted(item.clear, path + '.clear')) {
            return false;
        }
    }

    if (item.noteId.length > 0) {
        if (!context.member('noteId', path + '.noteId') || !context.appendQuoted(item.noteId, path + '.noteId')) {
            return false;
        }
    }

    if (item.description.length > 0) {
        if (!context.member('description', path + '.description') || !context.appendQuoted(item.description, path + '.description')) {
            return false;
        }
    }

    if (item.image !== null) {
        if (!writeImagePlacementMembers(context, item.image, path)) {
            return false;
        }
    }

    if (item.marks.length > 0) {
        if (!context.member('marks', path + '.marks')) {
            return false;
        }

        if (!writeMarks(context, item.marks, path + '.marks')) {
            return false;
        }
    }

    if (!writeCarriers(context, item.x, path)) {
        return false;
    }

    writeUnknownBag(context, item.unknown, path);
    context.closeObject();

    return true;
}

function writeInlineItems(context: WriteContext, items: InlineItemModel[], path: string): boolean {
    context.openArray();

    for (let index = 0; index < items.length; index += 1) {
        if (index > 0) {
            context.push(',');
        }

        if (!writeInlineItem(context, items[index], path + '[' + index + ']')) {
            return false;
        }
    }

    context.closeArray();

    return true;
}

function writeBlock(context: WriteContext, block: BlockModel, path: string): boolean {
    context.openObject();

    if (!context.member('id', path + '.id') || !context.appendQuoted(block.id, path + '.id')) {
        return false;
    }

    if (!context.member('type', path + '.type') || !context.appendQuoted(block.type, path + '.type')) {
        return false;
    }

    if (block.styleId !== null) {
        if (!context.member('styleId', path + '.styleId') || !context.appendQuoted(block.styleId, path + '.styleId')) {
            return false;
        }
    }

    if (block.kind.length > 0) {
        if (!context.member('kind', path + '.kind') || !context.appendQuoted(block.kind, path + '.kind')) {
            return false;
        }
    }

    if (block.name.length > 0) {
        if (!context.member('name', path + '.name') || !context.appendQuoted(block.name, path + '.name')) {
            return false;
        }
    }

    if (block.hidden) {
        if (!context.member('hidden', path + '.hidden')) {
            return false;
        }

        context.append('true');
    }

    if (block.protected) {
        if (!context.member('protected', path + '.protected')) {
            return false;
        }

        context.append('true');
    }

    if (block.description.length > 0) {
        if (!context.member('description', path + '.description') || !context.appendQuoted(block.description, path + '.description')) {
            return false;
        }
    }

    if (block.fallback.length > 0) {
        if (!context.member('fallback', path + '.fallback') || !context.appendQuoted(block.fallback, path + '.fallback')) {
            return false;
        }
    }

    if (block.level !== 0) {
        if (!context.member('level', path + '.level')) {
            return false;
        }

        context.append(integerText(block.level));
    }

    if (block.quoteStyle.length > 0) {
        if (!context.member('quoteStyle', path + '.quoteStyle') || !context.appendQuoted(block.quoteStyle, path + '.quoteStyle')) {
            return false;
        }
    }

    if (block.quoteCitation.length > 0) {
        if (!context.member('quoteCitation', path + '.quoteCitation') || !context.appendQuoted(block.quoteCitation, path + '.quoteCitation')) {
            return false;
        }
    }

    if (block.codeLanguage.length > 0) {
        // The draft spells a code block's language as "language"; codeLanguage is only ever an alias read
        // on the way in, so writing the canonical name keeps the output stable.
        if (!context.member('language', path + '.language') || !context.appendQuoted(block.codeLanguage, path + '.language')) {
            return false;
        }
    }

    if (block.showLineNumbers) {
        if (!context.member('showLineNumbers', path + '.showLineNumbers')) {
            return false;
        }

        context.append('true');
    }

    if (block.wrap) {
        if (!context.member('wrap', path + '.wrap')) {
            return false;
        }

        context.append('true');
    }

    if (block.ordered) {
        if (!context.member('ordered', path + '.ordered')) {
            return false;
        }

        context.append('true');
    }

    if (block.numberingId !== null) {
        if (!context.member('numberingId', path + '.numberingId') || !context.appendQuoted(block.numberingId, path + '.numberingId')) {
            return false;
        }
    }

    if (block.numberingInstanceId !== null) {
        if (!context.member('numberingInstanceId', path + '.numberingInstanceId') || !context.appendQuoted(block.numberingInstanceId, path + '.numberingInstanceId')) {
            return false;
        }
    }

    if (block.start !== null) {
        if (!context.member('start', path + '.start')) {
            return false;
        }

        context.append(integerText(block.start));
    }

    if (block.restart) {
        if (!context.member('restart', path + '.restart')) {
            return false;
        }

        context.append('true');
    }

    if (block.content.length > 0) {
        if (!context.member('content', path + '.content')) {
            return false;
        }

        if (!writeInlineItems(context, block.content, path + '.content')) {
            return false;
        }
    }

    if (block.items.length > 0) {
        if (!context.member('items', path + '.items')) {
            return false;
        }

        if (!writeListItems(context, block.items, path + '.items')) {
            return false;
        }
    }

    if (block.columns.length > 0) {
        if (!context.member('columns', path + '.columns')) {
            return false;
        }

        if (!writeColumns(context, block.columns, path + '.columns')) {
            return false;
        }
    }

    if (block.rows.length > 0) {
        if (!context.member('rows', path + '.rows')) {
            return false;
        }

        if (!writeRows(context, block.rows, path + '.rows')) {
            return false;
        }
    }

    if (block.blocks.length > 0) {
        if (!context.member('blocks', path + '.blocks')) {
            return false;
        }

        if (!writeBlockArray(context, block.blocks, path + '.blocks')) {
            return false;
        }
    }

    if (block.format !== null) {
        if (!context.member('format', path + '.format')) {
            return false;
        }

        if (!writeParagraphFormat(context, block.format, path + '.format')) {
            return false;
        }
    }

    if (block.listFormat !== null) {
        if (!context.member('listFormat', path + '.listFormat')) {
            return false;
        }

        if (!writeListFormat(context, block.listFormat, path + '.listFormat')) {
            return false;
        }
    }

    if (block.tableFormat !== null) {
        if (!context.member('tableFormat', path + '.tableFormat')) {
            return false;
        }

        if (!writeTableFormat(context, block.tableFormat, path + '.tableFormat')) {
            return false;
        }
    }

    if (block.layout !== null) {
        if (!context.member('layout', path + '.layout')) {
            return false;
        }

        if (!writeBlockLayout(context, block.layout, path + '.layout')) {
            return false;
        }
    }

    if (block.image !== null) {
        if (!writeImagePlacementMembers(context, block.image, path)) {
            return false;
        }
    }

    if (!writeCarriers(context, block.x, path)) {
        return false;
    }

    writeUnknownBag(context, block.unknown, path);
    context.closeObject();

    return true;
}

function writeBlockArray(context: WriteContext, blocks: BlockModel[], path: string): boolean {
    context.openArray();

    for (let index = 0; index < blocks.length; index += 1) {
        if (index > 0) {
            context.push(',');
        }

        if (!writeBlock(context, blocks[index], path + '[' + index + ']')) {
            return false;
        }
    }

    context.closeArray();

    return true;
}

function writeListItems(context: WriteContext, items: ListItemModel[], path: string): boolean {
    context.openArray();

    for (let index = 0; index < items.length; index += 1) {
        if (index > 0) {
            context.push(',');
        }

        const item = items[index];
        const at = path + '[' + index + ']';

        context.openObject();

        if (!context.member('id', at + '.id') || !context.appendQuoted(item.id, at + '.id')) {
            return false;
        }

        if (item.blocks.length > 0) {
            if (!context.member('blocks', at + '.blocks')) {
                return false;
            }

            if (!writeBlockArray(context, item.blocks, at + '.blocks')) {
                return false;
            }
        }

        if (item.checked !== null) {
            if (!context.member('checked', at + '.checked')) {
                return false;
            }

            context.append(item.checked ? 'true' : 'false');
        }

        if (!writeCarriers(context, item.x, at)) {
            return false;
        }

        writeUnknownBag(context, item.unknown, at);
        context.closeObject();
    }

    context.closeArray();

    return true;
}

function writeColumns(context: WriteContext, columns: TableColumnModel[], path: string): boolean {
    context.openArray();

    for (let index = 0; index < columns.length; index += 1) {
        if (index > 0) {
            context.push(',');
        }

        const at = path + '[' + index + ']';

        context.openObject();

        if (columns[index].width !== null) {
            if (!context.member('width', at + '.width')) {
                return false;
            }

            if (!writeLength(context, columns[index].width, at + '.width')) {
                return false;
            }
        }

        context.closeObject();
    }

    context.closeArray();

    return true;
}

function writeRows(context: WriteContext, rows: TableRowModel[], path: string): boolean {
    context.openArray();

    for (let index = 0; index < rows.length; index += 1) {
        if (index > 0) {
            context.push(',');
        }

        if (!writeRow(context, rows[index], path + '[' + index + ']')) {
            return false;
        }
    }

    context.closeArray();

    return true;
}

function writeRow(context: WriteContext, row: TableRowModel, path: string): boolean {
    context.openObject();

    if (!context.member('id', path + '.id') || !context.appendQuoted(row.id, path + '.id')) {
        return false;
    }

    if (row.header) {
        if (!context.member('header', path + '.header')) {
            return false;
        }

        context.append('true');
    }

    if (row.height !== null) {
        if (!context.member('height', path + '.height')) {
            return false;
        }

        if (!writeLength(context, row.height, path + '.height')) {
            return false;
        }
    }

    if (row.heightRule.length > 0) {
        if (!context.member('heightRule', path + '.heightRule') || !context.appendQuoted(row.heightRule, path + '.heightRule')) {
            return false;
        }
    }

    if (row.cantSplit) {
        if (!context.member('cantSplit', path + '.cantSplit')) {
            return false;
        }

        context.append('true');
    }

    if (!context.member('cells', path + '.cells')) {
        return false;
    }

    if (!writeCells(context, row.cells, path + '.cells')) {
        return false;
    }

    if (!writeCarriers(context, row.x, path)) {
        return false;
    }

    writeUnknownBag(context, row.unknown, path);
    context.closeObject();

    return true;
}

function writeCells(context: WriteContext, cells: TableCellModel[], path: string): boolean {
    context.openArray();

    for (let index = 0; index < cells.length; index += 1) {
        if (index > 0) {
            context.push(',');
        }

        if (!writeCell(context, cells[index], path + '[' + index + ']')) {
            return false;
        }
    }

    context.closeArray();

    return true;
}

function writeCell(context: WriteContext, cell: TableCellModel, path: string): boolean {
    context.openObject();

    if (!context.member('id', path + '.id') || !context.appendQuoted(cell.id, path + '.id')) {
        return false;
    }

    if (cell.blocks.length > 0) {
        if (!context.member('blocks', path + '.blocks')) {
            return false;
        }

        if (!writeBlockArray(context, cell.blocks, path + '.blocks')) {
            return false;
        }
    }

    if (cell.colSpan !== 1) {
        if (!context.member('colSpan', path + '.colSpan')) {
            return false;
        }

        context.append(integerText(cell.colSpan));
    }

    if (cell.rowSpan !== 1) {
        if (!context.member('rowSpan', path + '.rowSpan')) {
            return false;
        }

        context.append(integerText(cell.rowSpan));
    }

    if (cell.header) {
        if (!context.member('header', path + '.header')) {
            return false;
        }

        context.append('true');
    }

    if (cell.background !== null) {
        if (!context.member('background', path + '.background')) {
            return false;
        }

        if (!writeColor(context, cell.background, path + '.background')) {
            return false;
        }
    }

    if (cell.vAlign.length > 0) {
        if (!context.member('vAlign', path + '.vAlign') || !context.appendQuoted(cell.vAlign, path + '.vAlign')) {
            return false;
        }
    }

    if (cell.borders !== null) {
        if (!context.member('borders', path + '.borders')) {
            return false;
        }

        if (!writeTableBorders(context, cell.borders, path + '.borders')) {
            return false;
        }
    }

    if (cell.padding !== null) {
        if (!context.member('padding', path + '.padding')) {
            return false;
        }

        if (!writeTablePadding(context, cell.padding, path + '.padding')) {
            return false;
        }
    }

    if (cell.width !== null) {
        if (!context.member('width', path + '.width')) {
            return false;
        }

        if (!writeLength(context, cell.width, path + '.width')) {
            return false;
        }
    }

    if (cell.direction.length > 0) {
        if (!context.member('direction', path + '.direction') || !context.appendQuoted(cell.direction, path + '.direction')) {
            return false;
        }
    }

    if (cell.noWrap) {
        if (!context.member('noWrap', path + '.noWrap')) {
            return false;
        }

        context.append('true');
    }

    if (!writeCarriers(context, cell.x, path)) {
        return false;
    }

    writeUnknownBag(context, cell.unknown, path);
    context.closeObject();

    return true;
}

// ---------------------------------------------------------------------------
// Registries.

function writeStyleCatalog(context: WriteContext, catalog: StylesCatalogModel, path: string): boolean {
    context.openObject();

    if (catalog.defaults !== null) {
        if (!context.member('defaults', path + '.defaults')) {
            return false;
        }

        context.openObject();

        if (catalog.defaults.format !== null) {
            if (!context.member('format', path + '.defaults.format')) {
                return false;
            }

            if (!writeParagraphFormat(context, catalog.defaults.format, path + '.defaults.format')) {
                return false;
            }
        }

        if (catalog.defaults.marks.length > 0) {
            if (!context.member('marks', path + '.defaults.marks')) {
                return false;
            }

            if (!writeMarks(context, catalog.defaults.marks, path + '.defaults.marks')) {
                return false;
            }
        }

        writeUnknownBag(context, catalog.defaults.unknown, path + '.defaults');
        context.closeObject();
    }

    if (!context.member('items', path + '.items')) {
        return false;
    }

    context.openObject();

    for (const entry of catalog.items) {
        if (!context.member(entry[0], path + '.items.' + entry[0])) {
            return false;
        }

        if (!writeStyleDefinition(context, entry[1], path + '.items.' + entry[0])) {
            return false;
        }
    }

    context.closeObject();
    context.closeObject();

    return true;
}

function writeStyleDefinition(context: WriteContext, style: StyleDefinitionModel, path: string): boolean {
    context.openObject();

    if (!context.member('type', path + '.type') || !context.appendQuoted(style.type, path + '.type')) {
        return false;
    }

    if (style.name.length > 0) {
        if (!context.member('name', path + '.name') || !context.appendQuoted(style.name, path + '.name')) {
            return false;
        }
    }

    if (style.builtin.length > 0) {
        if (!context.member('builtin', path + '.builtin') || !context.appendQuoted(style.builtin, path + '.builtin')) {
            return false;
        }
    }

    if (style.basedOn !== null) {
        if (!context.member('basedOn', path + '.basedOn') || !context.appendQuoted(style.basedOn, path + '.basedOn')) {
            return false;
        }
    }

    if (style.next !== null) {
        if (!context.member('next', path + '.next') || !context.appendQuoted(style.next, path + '.next')) {
            return false;
        }
    }

    if (style.link !== null) {
        if (!context.member('link', path + '.link') || !context.appendQuoted(style.link, path + '.link')) {
            return false;
        }
    }

    if (style.hidden) {
        if (!context.member('hidden', path + '.hidden')) {
            return false;
        }

        context.append('true');
    }

    if (style.quick) {
        if (!context.member('quick', path + '.quick')) {
            return false;
        }

        context.append('true');
    }

    if (style.priority !== 0) {
        if (!context.member('priority', path + '.priority')) {
            return false;
        }

        context.append(integerText(style.priority));
    }

    if (style.marks.length > 0) {
        if (!context.member('marks', path + '.marks')) {
            return false;
        }

        if (!writeMarks(context, style.marks, path + '.marks')) {
            return false;
        }
    }

    if (style.format !== null) {
        if (!context.member('format', path + '.format')) {
            return false;
        }

        if (!writeParagraphFormat(context, style.format, path + '.format')) {
            return false;
        }
    }

    if (style.tableFormat !== null) {
        if (!context.member('tableFormat', path + '.tableFormat')) {
            return false;
        }

        if (!writeTableFormat(context, style.tableFormat, path + '.tableFormat')) {
            return false;
        }
    }

    if (style.listFormat !== null) {
        if (!context.member('listFormat', path + '.listFormat')) {
            return false;
        }

        if (!writeListFormat(context, style.listFormat, path + '.listFormat')) {
            return false;
        }
    }

    if (style.conditions !== null) {
        if (!context.member('conditions', path + '.conditions')) {
            return false;
        }

        if (!writeConditions(context, style.conditions, path + '.conditions')) {
            return false;
        }
    }

    if (!writeCarriers(context, style.x, path)) {
        return false;
    }

    writeUnknownBag(context, style.unknown, path);
    context.closeObject();

    return true;
}

function writeConditions(context: WriteContext, conditions: StyleConditionsModel, path: string): boolean {
    context.openObject();

    const slots: { name: string; condition: StyleConditionModel | null }[] = [
        { name: 'firstRow', condition: conditions.firstRow },
        { name: 'lastRow', condition: conditions.lastRow },
        { name: 'firstCol', condition: conditions.firstCol },
        { name: 'lastCol', condition: conditions.lastCol },
        { name: 'bandedRows', condition: conditions.bandedRows },
        { name: 'bandedCols', condition: conditions.bandedCols },
        { name: 'topLeft', condition: conditions.topLeft },
        { name: 'topRight', condition: conditions.topRight },
        { name: 'bottomLeft', condition: conditions.bottomLeft },
        { name: 'bottomRight', condition: conditions.bottomRight },
    ];

    for (const slot of slots) {
        if (slot.condition === null) {
            continue;
        }

        if (!context.member(slot.name, path + '.' + slot.name)) {
            return false;
        }

        context.openObject();

        if (slot.condition.format !== null) {
            if (!context.member('format', path + '.' + slot.name + '.format')) {
                return false;
            }

            if (!writeParagraphFormat(context, slot.condition.format, path + '.' + slot.name + '.format')) {
                return false;
            }
        }

        if (slot.condition.marks.length > 0) {
            if (!context.member('marks', path + '.' + slot.name + '.marks')) {
                return false;
            }

            if (!writeMarks(context, slot.condition.marks, path + '.' + slot.name + '.marks')) {
                return false;
            }
        }

        if (slot.condition.background !== null) {
            if (!context.member('background', path + '.' + slot.name + '.background')) {
                return false;
            }

            if (!writeColor(context, slot.condition.background, path + '.' + slot.name + '.background')) {
                return false;
            }
        }

        if (slot.condition.borders !== null) {
            if (!context.member('borders', path + '.' + slot.name + '.borders')) {
                return false;
            }

            if (!writeTableBorders(context, slot.condition.borders, path + '.' + slot.name + '.borders')) {
                return false;
            }
        }

        writeUnknownBag(context, slot.condition.unknown, path + '.' + slot.name);
        context.closeObject();
    }

    context.closeObject();

    return true;
}

function writeNumberingRegistry(context: WriteContext, registry: Map<string, NumberingDefinitionModel>, path: string): boolean {
    context.openObject();

    for (const entry of registry) {
        if (!context.member(entry[0], path + '.' + entry[0])) {
            return false;
        }

        if (!writeNumberingDefinition(context, entry[1], path + '.' + entry[0])) {
            return false;
        }
    }

    context.closeObject();

    return true;
}

function writeNumberingDefinition(context: WriteContext, definition: NumberingDefinitionModel, path: string): boolean {
    context.openObject();

    if (definition.multiLevel) {
        if (!context.member('multiLevel', path + '.multiLevel')) {
            return false;
        }

        context.append('true');
    }

    if (!context.member('levels', path + '.levels')) {
        return false;
    }

    context.openArray();

    for (let index = 0; index < definition.levels.length; index += 1) {
        if (index > 0) {
            context.push(',');
        }

        if (!writeNumberingLevel(context, definition.levels[index], path + '.levels[' + index + ']')) {
            return false;
        }
    }

    context.closeArray();

    if (!writeCarriers(context, definition.x, path)) {
        return false;
    }

    writeUnknownBag(context, definition.unknown, path);
    context.closeObject();

    return true;
}

function writeNumberingLevel(context: WriteContext, level: NumberingLevelModel, path: string): boolean {
    context.openObject();

    if (!context.member('level', path + '.level')) {
        return false;
    }

    context.append(integerText(level.level));

    if (level.format.length > 0) {
        if (!context.member('format', path + '.format') || !context.appendQuoted(level.format, path + '.format')) {
            return false;
        }
    }

    if (level.text.length > 0) {
        if (!context.member('text', path + '.text') || !context.appendQuoted(level.text, path + '.text')) {
            return false;
        }
    }

    if (level.start !== null) {
        if (!context.member('start', path + '.start')) {
            return false;
        }

        context.append(integerText(level.start));
    }

    if (level.suffix.length > 0) {
        if (!context.member('suffix', path + '.suffix') || !context.appendQuoted(level.suffix, path + '.suffix')) {
            return false;
        }
    }

    if (level.restartAfter !== null) {
        if (!context.member('restartAfter', path + '.restartAfter')) {
            return false;
        }

        context.append(integerText(level.restartAfter));
    }

    if (level.indent !== null) {
        if (!context.member('indent', path + '.indent')) {
            return false;
        }

        if (!writeIndent(context, level.indent, path + '.indent')) {
            return false;
        }
    }

    if (level.marks.length > 0) {
        if (!context.member('marks', path + '.marks')) {
            return false;
        }

        if (!writeMarks(context, level.marks, path + '.marks')) {
            return false;
        }
    }

    if (!writeCarriers(context, level.x, path)) {
        return false;
    }

    writeUnknownBag(context, level.unknown, path);
    context.closeObject();

    return true;
}

function writeNumberingInstances(context: WriteContext, registry: Map<string, NumberingInstanceModel>, path: string): boolean {
    context.openObject();

    for (const entry of registry) {
        if (!context.member(entry[0], path + '.' + entry[0])) {
            return false;
        }

        if (!writeNumberingInstance(context, entry[1], path + '.' + entry[0])) {
            return false;
        }
    }

    context.closeObject();

    return true;
}

function writeNumberingInstance(context: WriteContext, instance: NumberingInstanceModel, path: string): boolean {
    context.openObject();

    if (instance.numberingId !== null) {
        if (!context.member('numberingId', path + '.numberingId') || !context.appendQuoted(instance.numberingId, path + '.numberingId')) {
            return false;
        }
    }

    if (!writeCarriers(context, instance.x, path)) {
        return false;
    }

    writeUnknownBag(context, instance.unknown, path);
    context.closeObject();

    return true;
}

function writeResourceRegistry(context: WriteContext, registry: Map<string, ResourceDescriptorModel>, path: string): boolean {
    context.openObject();

    for (const entry of registry) {
        if (!context.member(entry[0], path + '.' + entry[0])) {
            return false;
        }

        if (!writeResourceDescriptor(context, entry[1], path + '.' + entry[0])) {
            return false;
        }
    }

    context.closeObject();

    return true;
}

function writeResourceDescriptor(context: WriteContext, descriptor: ResourceDescriptorModel, path: string): boolean {
    context.openObject();

    if (descriptor.kind.length > 0) {
        if (!context.member('kind', path + '.kind') || !context.appendQuoted(descriptor.kind, path + '.kind')) {
            return false;
        }
    }

    const image = descriptor.image;
    const font = descriptor.font;
    const file = descriptor.file;

    const mediaType = image !== null ? image.mediaType : file !== null ? file.mediaType : '';

    if (mediaType.length > 0) {
        if (!context.member('mediaType', path + '.mediaType') || !context.appendQuoted(mediaType, path + '.mediaType')) {
            return false;
        }
    }

    if (image !== null) {
        if (image.width !== null) {
            if (!context.member('width', path + '.width')) {
                return false;
            }

            context.append(numberText(image.width));
        }

        if (image.height !== null) {
            if (!context.member('height', path + '.height')) {
                return false;
            }

            context.append(numberText(image.height));
        }

        if (image.dpi !== null) {
            if (!context.member('dpi', path + '.dpi')) {
                return false;
            }

            context.append(numberText(image.dpi));
        }

        if (image.sha256.length > 0) {
            if (!context.member('sha256', path + '.sha256') || !context.appendQuoted(image.sha256, path + '.sha256')) {
                return false;
            }
        }

        if (image.bytes !== null) {
            if (!context.member('bytes', path + '.bytes')) {
                return false;
            }

            context.append(image.bytes);
        }
    }

    if (font !== null) {
        if (font.family.length > 0) {
            if (!context.member('family', path + '.family') || !context.appendQuoted(font.family, path + '.family')) {
                return false;
            }
        }

        if (font.postscriptName.length > 0) {
            if (!context.member('postscriptName', path + '.postscriptName') || !context.appendQuoted(font.postscriptName, path + '.postscriptName')) {
                return false;
            }
        }

        if (font.embedded) {
            if (!context.member('embedded', path + '.embedded')) {
                return false;
            }

            context.append('true');
        }

        if (font.subset) {
            if (!context.member('subset', path + '.subset')) {
                return false;
            }

            context.append('true');
        }

        if (font.format.length > 0) {
            if (!context.member('format', path + '.format') || !context.appendQuoted(font.format, path + '.format')) {
                return false;
            }
        }

        if (font.toUnicode) {
            if (!context.member('toUnicode', path + '.toUnicode')) {
                return false;
            }

            context.append('true');
        }

        if (font.substitute.length > 0) {
            if (!context.member('substitute', path + '.substitute') || !context.appendQuoted(font.substitute, path + '.substitute')) {
                return false;
            }
        }
    }

    if (file !== null && file.name.length > 0) {
        if (!context.member('name', path + '.name') || !context.appendQuoted(file.name, path + '.name')) {
            return false;
        }
    }

    if (descriptor.source !== null) {
        if (!context.member('source', path + '.source')) {
            return false;
        }

        if (!writeResourceSource(context, descriptor.source, path + '.source')) {
            return false;
        }
    }

    if (image !== null && !writeUnknownBag(context, image.unknown, path)) {
        return false;
    }

    if (font !== null && !writeUnknownBag(context, font.unknown, path)) {
        return false;
    }

    if (file !== null && !writeUnknownBag(context, file.unknown, path)) {
        return false;
    }

    if (!writeCarriers(context, descriptor.x, path)) {
        return false;
    }

    writeUnknownBag(context, descriptor.unknown, path);
    context.closeObject();

    return true;
}

function writeResourceSource(context: WriteContext, source: ResourceSourceModel, path: string): boolean {
    context.openObject();

    if (source.kind.length > 0) {
        if (!context.member('kind', path + '.kind') || !context.appendQuoted(source.kind, path + '.kind')) {
            return false;
        }
    }

    if (source.data.length > 0) {
        if (!context.member('data', path + '.data') || !context.appendQuoted(source.data, path + '.data')) {
            return false;
        }
    }

    if (source.href.length > 0) {
        if (!context.member('href', path + '.href') || !context.appendQuoted(source.href, path + '.href')) {
            return false;
        }
    }

    if (source.storageId.length > 0) {
        if (!context.member('storageId', path + '.storageId') || !context.appendQuoted(source.storageId, path + '.storageId')) {
            return false;
        }
    }

    if (source.path.length > 0) {
        if (!context.member('path', path + '.path') || !context.appendQuoted(source.path, path + '.path')) {
            return false;
        }
    }

    writeUnknownBag(context, source.unknown, path);
    context.closeObject();

    return true;
}

// ---------------------------------------------------------------------------
// Envelope.

function writeMeta(context: WriteContext, meta: MetaModel, path: string): boolean {
    context.openObject();

    const texts: { name: string; value: string }[] = [
        { name: 'title', value: meta.title },
        { name: 'subject', value: meta.subject },
        { name: 'description', value: meta.description },
        { name: 'category', value: meta.category },
        { name: 'language', value: meta.language },
        { name: 'created', value: meta.created },
        { name: 'modified', value: meta.modified },
        { name: 'lastModifiedBy', value: meta.lastModifiedBy },
    ];

    for (const field of texts) {
        if (field.value.length === 0) {
            continue;
        }

        if (!context.member(field.name, path + '.' + field.name) || !context.appendQuoted(field.value, path + '.' + field.name)) {
            return false;
        }
    }

    if (meta.keywords.length > 0) {
        if (!context.member('keywords', path + '.keywords')) {
            return false;
        }

        if (!writeStrings(context, meta.keywords, path + '.keywords')) {
            return false;
        }
    }

    if (meta.authors.length > 0) {
        if (!context.member('authors', path + '.authors')) {
            return false;
        }

        if (!writeStrings(context, meta.authors, path + '.authors')) {
            return false;
        }
    }

    if (meta.revision !== 0) {
        if (!context.member('revision', path + '.revision')) {
            return false;
        }

        context.append(integerText(meta.revision));
    }

    if (meta.custom.length > 0) {
        if (!context.member('custom', path + '.custom')) {
            return false;
        }

        context.openObject();

        for (const entry of meta.custom) {
            if (!context.member(entry.name, path + '.custom.' + entry.name)) {
                return false;
            }

            if (entry.kind === 'number') {
                context.append(entry.value);
            } else if (entry.kind === 'boolean') {
                context.append(entry.value === 'true' ? 'true' : 'false');
            } else if (!context.appendQuoted(entry.value, path + '.custom.' + entry.name)) {
                return false;
            }
        }

        context.closeObject();
    }

    context.closeObject();

    return true;
}

function writeSettings(context: WriteContext, settings: SettingsModel, path: string): boolean {
    context.openObject();

    if (settings.defaultLanguage.length > 0) {
        if (!context.member('defaultLanguage', path + '.defaultLanguage') || !context.appendQuoted(settings.defaultLanguage, path + '.defaultLanguage')) {
            return false;
        }
    }

    if (settings.direction.length > 0) {
        if (!context.member('direction', path + '.direction') || !context.appendQuoted(settings.direction, path + '.direction')) {
            return false;
        }
    }

    if (settings.defaultTabStop !== null) {
        if (!context.member('defaultTabStop', path + '.defaultTabStop')) {
            return false;
        }

        if (!writeLength(context, settings.defaultTabStop, path + '.defaultTabStop')) {
            return false;
        }
    }

    if (settings.trackRevisions) {
        if (!context.member('trackRevisions', path + '.trackRevisions')) {
            return false;
        }

        context.append('true');
    }

    if (settings.evenAndOddHeaders) {
        if (!context.member('evenAndOddHeaders', path + '.evenAndOddHeaders')) {
            return false;
        }

        context.append('true');
    }

    if (settings.mirrorMargins) {
        if (!context.member('mirrorMargins', path + '.mirrorMargins')) {
            return false;
        }

        context.append('true');
    }

    if (settings.extensions.length > 0) {
        if (!context.member('extensions', path + '.extensions')) {
            return false;
        }

        context.openArray();

        for (let index = 0; index < settings.extensions.length; index += 1) {
            if (index > 0) {
                context.push(',');
            }

            const declaration: ExtensionDeclaration = settings.extensions[index];

            context.openObject();

            if (!context.member('name', path + '.extensions[' + index + '].name') || !context.appendQuoted(declaration.name, path + '.extensions[' + index + '].name')) {
                return false;
            }

            if (declaration.schema.length > 0) {
                if (!context.member('schema', path + '.extensions[' + index + '].schema') || !context.appendQuoted(declaration.schema, path + '.extensions[' + index + '].schema')) {
                    return false;
                }
            }

            if (declaration.version.length > 0) {
                if (!context.member('version', path + '.extensions[' + index + '].version') || !context.appendQuoted(declaration.version, path + '.extensions[' + index + '].version')) {
                    return false;
                }
            }

            context.closeObject();
        }

        context.closeArray();
    }

    if (!writeCarriers(context, settings.x, path)) {
        return false;
    }

    writeUnknownBag(context, settings.unknown, path);
    context.closeObject();

    return true;
}

function writeSections(context: WriteContext, sections: SectionModel[], path: string): boolean {
    context.openArray();

    for (let index = 0; index < sections.length; index += 1) {
        if (index > 0) {
            context.push(',');
        }

        const section = sections[index];
        const at = path + '[' + index + ']';

        context.openObject();

        if (!context.member('id', at + '.id') || !context.appendQuoted(section.id, at + '.id')) {
            return false;
        }

        if (section.sectionBreak !== 'nextPage') {
            if (!context.member('break', at + '.break') || !context.appendQuoted(section.sectionBreak, at + '.break')) {
                return false;
            }
        }

        if (!context.member('blocks', at + '.blocks')) {
            return false;
        }

        if (!writeBlockArray(context, section.blocks, at + '.blocks')) {
            return false;
        }

        if (!writeCarriers(context, section.x, at)) {
            return false;
        }

        writeUnknownBag(context, section.unknown, at);
        context.closeObject();
    }

    context.closeArray();

    return true;
}

// ---------------------------------------------------------------------------
// The public entry point.

export function serializeDocument(model: DocumentModel, limits: ModelLimits, wire: WireLimits): { ok: boolean; text: string; diagnostics: Finding[]; truncated: boolean } {
    const context = new WriteContext(limits, wire);

    const validation = validateDocument(model, limits, wire.maxDiagnostics);
    let valid = !validation.truncated;

    for (const finding of validation.diagnostics) {
        if (finding.severity === SEVERITY_ERROR) {
            valid = false;
            break;
        }
    }

    if (!valid) {
        // The refusal itself is always reported, and the validation findings that follow share
        // the remaining budget: a finding that does not fit is a fact about the report, so the
        // result is marked truncated and stays a refusal.
        const diagnostics: Finding[] = [{
            code: WRITE_REFUSED,
            severity: SEVERITY_ERROR,
            message: 'the model is not valid, so writing it would produce a document that reads back differently; the model is refused rather than emitted.',
            path: '',
        }];
        let truncated = validation.truncated;

        for (const finding of validation.diagnostics) {
            if (diagnostics.length >= wire.maxDiagnostics) {
                truncated = true;
                break;
            }

            diagnostics.push(finding);
        }

        return { ok: false, text: '', diagnostics, truncated };
    }

    context.openObject();

    if (!context.member('schema', 'schema') || !context.appendQuoted(model.schema, 'schema')) {
        return finish(context, '');
    }

    if (!context.member('version', 'version')) {
        return finish(context, '');
    }

    context.append(integerText(model.version));

    if (model.minor !== 0) {
        if (!context.member('minor', 'minor')) {
            return finish(context, '');
        }

        context.append(integerText(model.minor));
    }

    if (!context.member('layoutMode', 'layoutMode') || !context.appendQuoted(model.layout, 'layoutMode')) {
        return finish(context, '');
    }

    if (model.features.length > 0) {
        if (!context.member('features', 'features')) {
            return finish(context, '');
        }

        if (!writeStrings(context, model.features, 'features')) {
            return finish(context, '');
        }
    }

    const metaEmpty = metaIsEmpty(model.meta);

    if (!metaEmpty) {
        if (!context.member('meta', 'meta')) {
            return finish(context, '');
        }

        if (!writeMeta(context, model.meta, 'meta')) {
            return finish(context, '');
        }
    }

    if (model.settings !== null) {
        if (!context.member('settings', 'settings')) {
            return finish(context, '');
        }

        if (!writeSettings(context, model.settings, 'settings')) {
            return finish(context, '');
        }
    }

    if (model.styles !== null) {
        if (!context.member('styles', 'styles')) {
            return finish(context, '');
        }

        if (!writeStyleCatalog(context, model.styles, 'styles')) {
            return finish(context, '');
        }
    }

    if (model.numbering !== null) {
        if (!context.member('numbering', 'numbering')) {
            return finish(context, '');
        }

        if (!writeNumberingRegistry(context, model.numbering, 'numbering')) {
            return finish(context, '');
        }
    }

    if (model.numberingInstances !== null) {
        if (!context.member('numberingInstances', 'numberingInstances')) {
            return finish(context, '');
        }

        if (!writeNumberingInstances(context, model.numberingInstances, 'numberingInstances')) {
            return finish(context, '');
        }
    }

    if (model.resources !== null) {
        if (!context.member('resources', 'resources')) {
            return finish(context, '');
        }

        if (!writeResourceRegistry(context, model.resources, 'resources')) {
            return finish(context, '');
        }
    }

    if (!context.member('sections', 'sections')) {
        return finish(context, '');
    }

    if (!writeSections(context, model.sections, 'sections')) {
        return finish(context, '');
    }

    if (!writeCarriers(context, model.x, 'document')) {
        return finish(context, '');
    }

    writeUnknownBag(context, model.unknown, 'document');
    context.closeObject();

    return finish(context, '');
}

function metaIsEmpty(meta: MetaModel): boolean {
    return (
        meta.title.length === 0
        && meta.subject.length === 0
        && meta.description.length === 0
        && meta.category.length === 0
        && meta.language.length === 0
        && meta.created.length === 0
        && meta.modified.length === 0
        && meta.lastModifiedBy.length === 0
        && meta.keywords.length === 0
        && meta.authors.length === 0
        && meta.revision === 0
        && meta.custom.length === 0
    );
}

function finish(context: WriteContext, _unused: string): { ok: boolean; text: string; diagnostics: Finding[]; truncated: boolean } {
    if (context.maxDepth > effectiveNestingDepth(context.wire)) {
        context.noteTooDeep();
    }

    if (context.bytes > context.wire.maxEncodedBytes) {
        context.noteOutputOversized();
    }

    if (context.failures.length > 0 || context.truncated) {
        return { ok: false, text: '', diagnostics: context.failures, truncated: context.truncated };
    }

    return { ok: true, text: context.chunks.join(''), diagnostics: [], truncated: false };
}
