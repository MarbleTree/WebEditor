// Binding the accepted DOM into the canonical M1 flow model. The envelope decision is made
// before any content is bound, because the draft's recovery vocabulary separates a document
// that cannot be parsed from one that parses but means something this milestone does not
// implement. Nothing is migrated here: a v1 document is reported, not converted.

import { DomValue, DomObject, DomString, DomNumber, DomArray, DomBool, DomNull } from '../serialization/wire';
import { CODE, BindContext, boundedKey } from '../validation/diagnostics';
import {
    boolMember, boolOrNullMember, colorMember, intMember, intOrNullMember, lengthMember, pixelMember,
    doubleMember, byteMember, arrayItems, stringItems, preserveOrRefuse, textMember, textOrNullMember,
    memberPath, elementPath,
} from './readers';
import {
    DocumentModel, StylesCatalogModel, MetaModel, SettingsModel, SectionModel, BlockModel, InlineItemModel,
    MarkModel, ListItemModel, TableRowModel, TableColumnModel, TableCellModel, ParagraphFormatModel,
    ParagraphIndentModel, ParagraphSpacingModel, StyleNumberingModel, TableFormatModel, TablePaddingModel,
    TableBordersModel, TableBorderModel, TableLookModel, ListFormatModel, BlockLayoutModel,
    ImagePlacementModel, ImageSizeModel, ImageCropModel, ImageAnchorModel, NumberingDefinitionModel,
    NumberingLevelModel, NumberingInstanceModel, ResourceDescriptorModel, ResourceSourceModel,
    ImageResourceModel, FontResourceModel, FileResourceModel, ExtensionPayload, ExtensionDeclaration,
    MetaEntry, LengthValue, ColorValue, StyleDefaultsModel, StyleDefinitionModel, StyleConditionsModel,
    StyleConditionModel, UnknownBag, ExtensionMap,
    CANONICAL_SCHEMA, CANONICAL_VERSION, CANONICAL_LAYOUT,
} from './kinds';
import { isWithinRawJsonBounds } from './numeric';

function member(dom: DomObject, name: string): DomValue | null {
    const value = dom.members.get(name);

    return value === undefined ? null : value;
}

const DEFERRED_ENVELOPE_KEYS = ['theme', 'notes', 'comments', 'revisions', 'importReport', 'view'];
const DEFERRED_CAPABILITY_NAMES = ['notes', 'comments', 'tracked-changes', 'fixed-layout', 'east-asian', 'math'];
const LAYOUT_MODES = ['flow', 'paged', 'fixed'];

const IMAGE_PLACEMENT_NAMES = ['resourceId', 'alt', 'title', 'decorative', 'size', 'crop', 'rotation', 'flip', 'wrap', 'anchor', 'behindText', 'border', 'link', 'href'];

function emptyExtensionPayload(): ExtensionPayload {
    return { xml: '', json: null, resourceId: '', modelHash: '', unknown: null };
}

function bindExtensionPayload(ctx: BindContext, value: DomValue | null, path: string): ExtensionPayload {
    const payload = emptyExtensionPayload();

    if (value === null) {
        return payload;
    }

    if (value.kind !== 'object') {
        ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a JSON object.', path);
        return payload;
    }

    const unknown = new Map<string, DomValue>();

    for (const [name, child] of (value as DomObject).members) {
        if (name === 'xml') {
            payload.xml = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'resourceId') {
            payload.resourceId = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'modelHash') {
            payload.modelHash = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'json') {
            if (child === null) {
                continue;
            }

            if (!isWithinRawJsonBounds(child)) {
                ctx.note(CODE.limitExceeded, 'the extension payload at ' + path + ' is larger than the raw-JSON allowance of 4096 nodes within 64 levels.', path);
                continue;
            }

            payload.json = child;
            continue;
        }

        if (name === 'x') {
            ctx.noteUnrepresentable(name, path);
            continue;
        }

        preserveOrRefuse(ctx, name, child, path, unknown, null);
    }

    payload.unknown = unknown.size > 0 ? unknown : null;
    return payload;
}

function bindExtensionCarrier(ctx: BindContext, value: DomValue | null, path: string): ExtensionMap {
    if (value === null) {
        return null;
    }

    if (value.kind !== 'object') {
        ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a JSON object.', path);
        return null;
    }

    const map = new Map<string, ExtensionPayload>();

    for (const [namespace, payloadValue] of (value as DomObject).members) {
        map.set(namespace, bindExtensionPayload(ctx, payloadValue, memberPath(path, namespace)));
    }

    return map;
}

function bindParagraphIndent(ctx: BindContext, value: DomValue | null, path: string): ParagraphIndentModel | null {
    if (value === null) {
        return null;
    }

    if (value.kind !== 'object') {
        ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a JSON object.', path);
        return null;
    }

    const indent: ParagraphIndentModel = { left: null, right: null, firstLine: null, hanging: null };

    for (const [name, child] of (value as DomObject).members) {
        if (name === 'left') {
            indent.left = lengthMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'right') {
            indent.right = lengthMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'firstLine') {
            indent.firstLine = lengthMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'hanging') {
            indent.hanging = lengthMember(ctx, child, memberPath(path, name));
            continue;
        }

        ctx.noteUnrepresentable(name, path);
    }

    return indent;
}

function bindParagraphSpacing(ctx: BindContext, value: DomValue | null, path: string): ParagraphSpacingModel | null {
    if (value === null) {
        return null;
    }

    if (value.kind !== 'object') {
        ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a JSON object.', path);
        return null;
    }

    const spacing: ParagraphSpacingModel = { before: null, after: null, line: null, lineRule: '', beforeAuto: null, afterAuto: null };

    for (const [name, child] of (value as DomObject).members) {
        if (name === 'before') {
            spacing.before = lengthMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'after') {
            spacing.after = lengthMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'line') {
            spacing.line = doubleMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'lineRule') {
            spacing.lineRule = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'beforeAuto') {
            spacing.beforeAuto = boolOrNullMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'afterAuto') {
            spacing.afterAuto = boolOrNullMember(ctx, child, memberPath(path, name));
            continue;
        }

        ctx.noteUnrepresentable(name, path);
    }

    return spacing;
}

function bindStyleNumbering(ctx: BindContext, value: DomValue | null, path: string): StyleNumberingModel | null {
    if (value === null) {
        return null;
    }

    if (value.kind !== 'object') {
        ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a JSON object.', path);
        return null;
    }

    const numbering: StyleNumberingModel = { numberingId: '', level: 0 };

    for (const [name, child] of (value as DomObject).members) {
        if (name === 'numberingId') {
            numbering.numberingId = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'level') {
            numbering.level = intMember(ctx, child, memberPath(path, name));
            continue;
        }

        ctx.noteUnrepresentable(name, path);
    }

    return numbering;
}

function bindParagraphFormat(ctx: BindContext, value: DomValue | null, path: string): ParagraphFormatModel | null {
    if (value === null) {
        return null;
    }

    if (value.kind !== 'object') {
        ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a JSON object.', path);
        return null;
    }

    const format: ParagraphFormatModel = {
        align: '',
        indent: null,
        spacing: null,
        keepNext: null,
        keepLines: null,
        pageBreakBefore: null,
        outlineLevel: 0,
        direction: '',
        numbering: null,
    };

    for (const [name, child] of (value as DomObject).members) {
        if (name === 'align') {
            format.align = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'indent') {
            format.indent = bindParagraphIndent(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'spacing') {
            format.spacing = bindParagraphSpacing(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'keepNext') {
            format.keepNext = boolOrNullMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'keepLines') {
            format.keepLines = boolOrNullMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'pageBreakBefore') {
            format.pageBreakBefore = boolOrNullMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'outlineLevel') {
            format.outlineLevel = intMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'direction') {
            format.direction = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'numbering') {
            format.numbering = bindStyleNumbering(ctx, child, memberPath(path, name));
            continue;
        }

        ctx.noteUnrepresentable(name, path);
    }

    return format;
}

function bindTablePadding(ctx: BindContext, value: DomValue | null, path: string): TablePaddingModel | null {
    if (value === null) {
        return null;
    }

    if (value.kind === 'number') {
        return { all: lengthMember(ctx, value, path), top: null, right: null, bottom: null, left: null };
    }

    if (value.kind !== 'object') {
        ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a length or a padding object.', path);
        return null;
    }

    const padding: TablePaddingModel = { all: null, top: null, right: null, bottom: null, left: null };

    for (const [name, child] of (value as DomObject).members) {
        if (name === 'all') {
            padding.all = lengthMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'top') {
            padding.top = lengthMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'right') {
            padding.right = lengthMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'bottom') {
            padding.bottom = lengthMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'left') {
            padding.left = lengthMember(ctx, child, memberPath(path, name));
            continue;
        }

        ctx.noteUnrepresentable(name, path);
    }

    return padding;
}

function bindTableBorder(ctx: BindContext, value: DomValue | null, path: string): TableBorderModel | null {
    if (value === null) {
        return null;
    }

    if (value.kind !== 'object') {
        ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a JSON object.', path);
        return null;
    }

    const border: TableBorderModel = { style: '', width: null, color: null };

    for (const [name, child] of (value as DomObject).members) {
        if (name === 'style') {
            border.style = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'width') {
            border.width = lengthMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'color') {
            border.color = colorMember(ctx, child, memberPath(path, name));
            continue;
        }

        ctx.noteUnrepresentable(name, path);
    }

    return border;
}

function bindTableBorders(ctx: BindContext, value: DomValue | null, path: string): TableBordersModel | null {
    if (value === null) {
        return null;
    }

    if (value.kind !== 'object') {
        ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a JSON object.', path);
        return null;
    }

    const borders: TableBordersModel = { top: null, right: null, bottom: null, left: null, insideH: null, insideV: null, all: null };

    for (const [name, child] of (value as DomObject).members) {
        if (name === 'insideHorizontal') {
            borders.insideH = bindTableBorder(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'insideVertical') {
            borders.insideV = bindTableBorder(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'top') {
            borders.top = bindTableBorder(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'right') {
            borders.right = bindTableBorder(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'bottom') {
            borders.bottom = bindTableBorder(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'left') {
            borders.left = bindTableBorder(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'insideH') {
            borders.insideH = bindTableBorder(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'insideV') {
            borders.insideV = bindTableBorder(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'all') {
            borders.all = bindTableBorder(ctx, child, memberPath(path, name));
            continue;
        }

        ctx.noteUnrepresentable(name, path);
    }

    return borders;
}

function bindTableLook(ctx: BindContext, value: DomValue | null, path: string): TableLookModel | null {
    if (value === null) {
        return null;
    }

    if (value.kind !== 'object') {
        ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a JSON object.', path);
        return null;
    }

    const look: TableLookModel = {
        firstRow: null, lastRow: null, firstColumn: null, lastColumn: null, bandedRows: null,
        bandedColumns: null, topLeft: null, topRight: null, bottomLeft: null, bottomRight: null,
    };

    for (const [name, child] of (value as DomObject).members) {
        if (name === 'firstCol') {
            look.firstColumn = boolOrNullMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'lastCol') {
            look.lastColumn = boolOrNullMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'bandedCols') {
            look.bandedColumns = boolOrNullMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'firstRow') {
            look.firstRow = boolOrNullMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'lastRow') {
            look.lastRow = boolOrNullMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'firstColumn') {
            look.firstColumn = boolOrNullMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'lastColumn') {
            look.lastColumn = boolOrNullMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'bandedRows') {
            look.bandedRows = boolOrNullMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'bandedColumns') {
            look.bandedColumns = boolOrNullMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'topLeft') {
            look.topLeft = boolOrNullMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'topRight') {
            look.topRight = boolOrNullMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'bottomLeft') {
            look.bottomLeft = boolOrNullMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'bottomRight') {
            look.bottomRight = boolOrNullMember(ctx, child, memberPath(path, name));
            continue;
        }

        ctx.noteUnrepresentable(name, path);
    }

    return look;
}

function bindTableFormat(ctx: BindContext, value: DomValue | null, path: string): TableFormatModel | null {
    if (value === null) {
        return null;
    }

    if (value.kind !== 'object') {
        ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a JSON object.', path);
        return null;
    }

    const format: TableFormatModel = { cellPadding: null, borders: null, cellSpacing: null, look: null, direction: '', tableLayout: '' };

    for (const [name, child] of (value as DomObject).members) {
        if (name === 'cellPadding') {
            format.cellPadding = bindTablePadding(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'borders') {
            format.borders = bindTableBorders(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'cellSpacing') {
            format.cellSpacing = lengthMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'look') {
            format.look = bindTableLook(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'direction') {
            format.direction = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'tableLayout') {
            format.tableLayout = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        ctx.noteUnrepresentable(name, path);
    }

    return format;
}

function bindListFormat(ctx: BindContext, value: DomValue | null, path: string): ListFormatModel | null {
    if (value === null) {
        return null;
    }

    if (value.kind === 'string') {
        return { numberFormat: (value as DomString).value };
    }

    if (value.kind !== 'object') {
        ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a list format.', path);
        return null;
    }

    const format: ListFormatModel = { numberFormat: '' };

    for (const [name, child] of (value as DomObject).members) {
        if (name === 'numberFormat') {
            format.numberFormat = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'format') {
            format.numberFormat = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        ctx.noteUnrepresentable(name, path);
    }

    return format;
}

function bindBlockLayout(ctx: BindContext, value: DomValue | null, path: string): BlockLayoutModel | null {
    if (value === null) {
        return null;
    }

    if (value.kind !== 'object') {
        ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a JSON object.', path);
        return null;
    }

    const layout: BlockLayoutModel = { width: null, height: null, align: '', margin: null, display: '' };

    for (const [name, child] of (value as DomObject).members) {
        if (name === 'width') {
            layout.width = lengthMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'height') {
            layout.height = lengthMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'align') {
            layout.align = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'margin') {
            layout.margin = lengthMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'display') {
            layout.display = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        ctx.noteUnrepresentable(name, path);
    }

    return layout;
}

function bindImageSize(ctx: BindContext, value: DomValue | null, path: string): ImageSizeModel | null {
    if (value === null) {
        return null;
    }

    if (value.kind !== 'object') {
        ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a JSON object.', path);
        return null;
    }

    const size: ImageSizeModel = { width: null, height: null };

    for (const [name, child] of (value as DomObject).members) {
        if (name === 'width') {
            size.width = lengthMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'height') {
            size.height = lengthMember(ctx, child, memberPath(path, name));
            continue;
        }

        ctx.noteUnrepresentable(name, path);
    }

    return size;
}

function bindImageCrop(ctx: BindContext, value: DomValue | null, path: string): ImageCropModel | null {
    if (value === null) {
        return null;
    }

    if (value.kind !== 'object') {
        ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a JSON object.', path);
        return null;
    }

    const crop: ImageCropModel = { left: null, top: null, right: null, bottom: null };

    for (const [name, child] of (value as DomObject).members) {
        if (name === 'left') {
            crop.left = lengthMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'top') {
            crop.top = lengthMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'right') {
            crop.right = lengthMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'bottom') {
            crop.bottom = lengthMember(ctx, child, memberPath(path, name));
            continue;
        }

        ctx.noteUnrepresentable(name, path);
    }

    return crop;
}

function bindImageAnchor(ctx: BindContext, value: DomValue | null, path: string): ImageAnchorModel | null {
    if (value === null) {
        return null;
    }

    if (value.kind !== 'object') {
        ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a JSON object.', path);
        return null;
    }

    const anchor: ImageAnchorModel = { to: '', hAlign: '', vAlign: '', x: null, y: null };

    for (const [name, child] of (value as DomObject).members) {
        if (name === 'to') {
            anchor.to = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'hAlign') {
            anchor.hAlign = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'vAlign') {
            anchor.vAlign = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'x') {
            anchor.x = lengthMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'y') {
            anchor.y = lengthMember(ctx, child, memberPath(path, name));
            continue;
        }

        ctx.noteUnrepresentable(name, path);
    }

    return anchor;
}

function bindImageLinkHref(ctx: BindContext, value: DomValue | null, path: string): string {
    if (value === null) {
        return '';
    }

    if (value.kind === 'string') {
        return (value as DomString).value;
    }

    if (value.kind !== 'object') {
        ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a link.', path);
        return '';
    }

    let href = '';

    for (const [name, child] of (value as DomObject).members) {
        if (name === 'href') {
            href = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        ctx.noteUnrepresentable(name, path);
    }

    return href;
}

function bindImagePlacement(ctx: BindContext, members: Map<string, DomValue>, path: string): ImagePlacementModel {
    const placement: ImagePlacementModel = {
        resourceId: '', alt: '', title: '', decorative: false, behindText: false, flip: '', wrap: '',
        rotation: 0, size: null, crop: null, anchor: null, border: null, href: '', unknown: null,
    };

    const unknown = new Map<string, DomValue>();

    for (const [name, child] of members) {
        if (name !== 'effects' && IMAGE_PLACEMENT_NAMES.indexOf(name) < 0) {
            continue;
        }

        if (name === 'resourceId') {
            placement.resourceId = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'alt') {
            placement.alt = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'title') {
            placement.title = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'decorative') {
            placement.decorative = boolMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'behindText') {
            placement.behindText = boolMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'flip') {
            placement.flip = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'wrap') {
            placement.wrap = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'rotation') {
            placement.rotation = intMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'size') {
            placement.size = bindImageSize(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'crop') {
            placement.crop = bindImageCrop(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'anchor') {
            placement.anchor = bindImageAnchor(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'border') {
            placement.border = bindTableBorder(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'link' || name === 'href') {
            placement.href = bindImageLinkHref(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'effects') {
            ctx.noteUnrepresentable(name, path);
            continue;
        }

        preserveOrRefuse(ctx, name, child, path, unknown, null);
    }

    placement.unknown = unknown.size > 0 ? unknown : null;
    return placement;
}

function bindMark(ctx: BindContext, value: DomValue, path: string): MarkModel {
    const mark: MarkModel = {
        type: '', style: '', double: false, href: '', title: '', target: '', value: null,
        styleId: null, description: '', x: null, unknown: null,
    };

    if (value.kind === 'string') {
        mark.type = (value as DomString).value;
        return mark;
    }

    if (value.kind !== 'object') {
        ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a mark.', path);
        return mark;
    }

    const unknown = new Map<string, DomValue>();
    let valueSeen = false;
    let colorSeen = false;

    for (const [name, child] of (value as DomObject).members) {
        if (name === 'type') {
            mark.type = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'style') {
            mark.style = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'double') {
            mark.double = boolMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'href') {
            mark.href = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'title') {
            mark.title = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'target') {
            mark.target = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'description') {
            mark.description = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'styleId') {
            mark.styleId = textOrNullMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'value') {
            valueSeen = true;
            mark.value = colorMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'color') {
            colorSeen = true;
            mark.value = colorMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'x') {
            mark.x = bindExtensionCarrier(ctx, child, memberPath(path, name));
            continue;
        }

        preserveOrRefuse(ctx, name, child, path, unknown, null);
    }

    if (valueSeen && colorSeen) {
        ctx.note(CODE.envelopeConflict, 'the mark at ' + path + ' names its colour twice, once as value and once as color.', path);
    }

    mark.unknown = unknown.size > 0 ? unknown : null;
    return mark;
}

function bindInlineItem(ctx: BindContext, value: DomValue, path: string): InlineItemModel {
    const item: InlineItemModel = {
        type: '', text: '', kind: '', clear: '', noteId: '', description: '', marks: [],
        image: null, x: null, unknown: null,
    };

    if (value.kind !== 'object') {
        ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a JSON object.', path);
        return item;
    }

    const members = (value as DomObject).members;
    const typeValue = members.get('type');
    let authoredType = typeValue !== null && typeValue !== undefined;
    let type = authoredType ? textMember(ctx, typeValue as DomValue, memberPath(path, 'type')) : '';
    const isImage = type === 'image';

    const unknown = new Map<string, DomValue>();
    const marks: MarkModel[] = [];

    for (const [name, child] of members) {
        if (name === 'type') {
            continue;
        }

        if (name === 'text') {
            item.text = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'kind') {
            item.kind = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'clear') {
            item.clear = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'noteId') {
            item.noteId = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'description') {
            item.description = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'marks') {
            for (let index = 0; index < arrayItems(ctx, child, memberPath(path, name)).length; index += 1) {
                const holder = arrayItems(ctx, child, memberPath(path, name))[index];
                marks.push(bindMark(ctx, holder, elementPath(memberPath(path, name), index)));
            }

            continue;
        }

        if (name === 'x') {
            item.x = bindExtensionCarrier(ctx, child, memberPath(path, name));
            continue;
        }

        if (isImage && IMAGE_PLACEMENT_NAMES.indexOf(name) >= 0) {
            continue;
        }

        preserveOrRefuse(ctx, name, child, path, unknown, null);
    }

    if (isImage) {
        item.image = bindImagePlacement(ctx, members, path);
    }

    // Section 5.1: a run may be written with no type at all, in which case a non-empty text
    // member binds it as a text run rather than a malformed node.
    if (!authoredType && item.text.length > 0) {
        type = 'text';
    }

    item.type = type;
    item.marks = marks;
    item.unknown = unknown.size > 0 ? unknown : null;
    return item;
}

function bindListItem(ctx: BindContext, value: DomValue, path: string): ListItemModel {
    const item: ListItemModel = { id: '', blocks: [], checked: null, x: null, unknown: null };

    if (value.kind !== 'object') {
        ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a JSON object.', path);
        return item;
    }

    const unknown = new Map<string, DomValue>();

    for (const [name, child] of (value as DomObject).members) {
        if (name === 'id') {
            item.id = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'blocks') {
            item.blocks = bindBlockList(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'checked') {
            item.checked = boolOrNullMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'x') {
            item.x = bindExtensionCarrier(ctx, child, memberPath(path, name));
            continue;
        }

        preserveOrRefuse(ctx, name, child, path, unknown, null);
    }

    item.unknown = unknown.size > 0 ? unknown : null;
    return item;
}

function bindTableRow(ctx: BindContext, value: DomValue, path: string): TableRowModel {
    const row: TableRowModel = { id: '', header: false, height: null, heightRule: '', cantSplit: false, cells: [], x: null, unknown: null };

    if (value.kind !== 'object') {
        ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a JSON object.', path);
        return row;
    }

    const unknown = new Map<string, DomValue>();

    for (const [name, child] of (value as DomObject).members) {
        if (name === 'id') {
            row.id = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'header') {
            row.header = boolMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'height') {
            row.height = lengthMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'heightRule') {
            row.heightRule = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'cantSplit') {
            row.cantSplit = boolMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'cells') {
            for (let index = 0; index < arrayItems(ctx, child, memberPath(path, name)).length; index += 1) {
                const holder = arrayItems(ctx, child, memberPath(path, name))[index];
                row.cells.push(bindTableCell(ctx, holder, elementPath(memberPath(path, name), index)));
            }

            continue;
        }

        if (name === 'x') {
            row.x = bindExtensionCarrier(ctx, child, memberPath(path, name));
            continue;
        }

        preserveOrRefuse(ctx, name, child, path, unknown, null);
    }

    row.unknown = unknown.size > 0 ? unknown : null;
    return row;
}

function bindTableCell(ctx: BindContext, value: DomValue, path: string): TableCellModel {
    const cell: TableCellModel = {
        id: '', blocks: [], colSpan: 1, rowSpan: 1, header: false, background: null, vAlign: '',
        borders: null, padding: null, width: null, direction: '', noWrap: false, x: null, unknown: null,
    };

    if (value.kind !== 'object') {
        ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a JSON object.', path);
        return cell;
    }

    const unknown = new Map<string, DomValue>();

    for (const [name, child] of (value as DomObject).members) {
        if (name === 'id') {
            cell.id = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'blocks') {
            cell.blocks = bindBlockList(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'colSpan') {
            cell.colSpan = intMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'rowSpan') {
            cell.rowSpan = intMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'header') {
            cell.header = boolMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'background') {
            cell.background = colorMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'vAlign') {
            cell.vAlign = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'borders') {
            cell.borders = bindTableBorders(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'padding') {
            cell.padding = bindTablePadding(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'width') {
            cell.width = lengthMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'direction') {
            cell.direction = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'noWrap') {
            cell.noWrap = boolMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'x') {
            cell.x = bindExtensionCarrier(ctx, child, memberPath(path, name));
            continue;
        }

        preserveOrRefuse(ctx, name, child, path, unknown, null);
    }

    cell.unknown = unknown.size > 0 ? unknown : null;
    return cell;
}

function itemUnknown(target: TableRowModel, unknown: Map<string, DomValue>): void {
    target.unknown = unknown.size > 0 ? unknown : null;
}

function bindTableColumn(ctx: BindContext, value: DomValue, path: string): TableColumnModel {
    if (value.kind === 'object') {
        return { width: lengthMember(ctx, member(value as DomObject, 'width'), memberPath(path, 'width')) };
    }

    return { width: lengthMember(ctx, value, path) };
}

function bindBlock(ctx: BindContext, value: DomValue, path: string): BlockModel {
    const block: BlockModel = {
        id: '', type: '', styleId: null, kind: '', name: '', hidden: false, protected: false,
        description: '', fallback: '', level: 0, quoteStyle: '', quoteCitation: '', codeLanguage: '',
        showLineNumbers: false, wrap: false, ordered: false, numberingId: null, numberingInstanceId: null,
        start: null, restart: false, content: [], items: [], columns: [], rows: [], blocks: [],
        format: null, tableFormat: null, listFormat: null, layout: null, image: null, x: null, unknown: null,
    };

    if (value.kind !== 'object') {
        ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a JSON object.', path);
        return block;
    }

    const members = (value as DomObject).members;
    const type = members.get('type');
    const blockType = type === undefined || type === null ? '' : textMember(ctx, type, memberPath(path, 'type'));
    const isImage = blockType === 'image';

    block.type = blockType;

    const unknown = new Map<string, DomValue>();

    for (const [name, child] of members) {
        if (name === 'type') {
            continue;
        }

        if (name === 'id') {
            block.id = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'styleId') {
            block.styleId = textOrNullMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'kind') {
            block.kind = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'name') {
            block.name = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'hidden') {
            block.hidden = boolMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'protected') {
            block.protected = boolMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'description') {
            block.description = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'fallback') {
            block.fallback = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'level') {
            block.level = intMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'quoteStyle') {
            block.quoteStyle = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'quoteCitation') {
            block.quoteCitation = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'language') {
            block.codeLanguage = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'codeLanguage') {
            block.codeLanguage = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'showLineNumbers') {
            block.showLineNumbers = boolMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'wrap') {
            if (isImage) {
                continue;
            }

            block.wrap = boolMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'ordered') {
            block.ordered = boolMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'numberingId') {
            block.numberingId = textOrNullMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'numberingInstanceId') {
            block.numberingInstanceId = textOrNullMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'start') {
            block.start = intOrNullMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'restart') {
            block.restart = boolMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'content') {
            for (let index = 0; index < arrayItems(ctx, child, memberPath(path, name)).length; index += 1) {
                const holder = arrayItems(ctx, child, memberPath(path, name))[index];
                block.content.push(bindInlineItem(ctx, holder, elementPath(memberPath(path, name), index)));
            }

            continue;
        }

        if (name === 'items') {
            for (let index = 0; index < arrayItems(ctx, child, memberPath(path, name)).length; index += 1) {
                const holder = arrayItems(ctx, child, memberPath(path, name))[index];
                block.items.push(bindListItem(ctx, holder, elementPath(memberPath(path, name), index)));
            }

            continue;
        }

        if (name === 'columns') {
            for (let index = 0; index < arrayItems(ctx, child, memberPath(path, name)).length; index += 1) {
                const holder = arrayItems(ctx, child, memberPath(path, name))[index];
                block.columns.push(bindTableColumn(ctx, holder, elementPath(memberPath(path, name), index)));
            }

            continue;
        }

        if (name === 'rows') {
            for (let index = 0; index < arrayItems(ctx, child, memberPath(path, name)).length; index += 1) {
                const holder = arrayItems(ctx, child, memberPath(path, name))[index];
                block.rows.push(bindRowFromValue(ctx, holder, elementPath(memberPath(path, name), index)));
            }

            continue;
        }

        if (name === 'blocks') {
            block.blocks = bindBlockList(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'format') {
            if (blockType === 'list') {
                block.listFormat = bindListFormat(ctx, child, memberPath(path, name));
                continue;
            }

            if (blockType === 'table') {
                block.tableFormat = bindTableFormat(ctx, child, memberPath(path, name));
                continue;
            }

            block.format = bindParagraphFormat(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'listFormat') {
            block.listFormat = bindListFormat(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'tableFormat') {
            block.tableFormat = bindTableFormat(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'layout') {
            block.layout = bindBlockLayout(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'x') {
            block.x = bindExtensionCarrier(ctx, child, memberPath(path, name));
            continue;
        }

        if (isImage && IMAGE_PLACEMENT_NAMES.indexOf(name) >= 0) {
            continue;
        }

        preserveOrRefuse(ctx, name, child, path, unknown, null);
    }

    if (isImage) {
        block.image = bindImagePlacement(ctx, members, path);
    }

    block.unknown = unknown.size > 0 ? unknown : null;
    return block;
}

function bindRowFromValue(ctx: BindContext, value: DomValue, path: string): TableRowModel {
    return bindTableRow(ctx, value, path);
}

function bindBlockList(ctx: BindContext, value: DomValue | null, path: string): BlockModel[] {
    const out: BlockModel[] = [];

    for (let index = 0; index < arrayItems(ctx, value, path).length; index += 1) {
        const holder = arrayItems(ctx, value, path)[index];
        out.push(bindBlock(ctx, holder, elementPath(path, index)));
    }

    return out;
}

function bindSection(ctx: BindContext, value: DomValue, path: string): SectionModel {
    const section: SectionModel = { id: '', sectionBreak: '', blocks: [], x: null, unknown: null };

    if (value.kind !== 'object') {
        ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a JSON object.', path);
        return section;
    }

    const unknown = new Map<string, DomValue>();

    for (const [name, child] of (value as DomObject).members) {
        if (name === 'id') {
            section.id = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'break') {
            section.sectionBreak = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'blocks') {
            section.blocks = bindBlockList(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'x') {
            section.x = bindExtensionCarrier(ctx, child, memberPath(path, name));
            continue;
        }

        preserveOrRefuse(ctx, name, child, path, unknown, null);
    }

    section.unknown = unknown.size > 0 ? unknown : null;

    // The upstream reader normalises an absent section break to nextPage, and the writer
    // omits nextPage, so the model never carries an empty break.
    if (section.sectionBreak === '') {
        section.sectionBreak = 'nextPage';
    }

    return section;
}

function bindMeta(ctx: BindContext, value: DomValue | null, path: string): MetaModel {
    const meta: MetaModel = {
        title: '', subject: '', description: '', category: '', language: '', created: '', modified: '',
        lastModifiedBy: '', keywords: [], authors: [], revision: 0, custom: [],
    };

    if (value === null) {
        return meta;
    }

    if (value.kind !== 'object') {
        ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a JSON object.', path);
        return meta;
    }

    for (const [name, child] of (value as DomObject).members) {
        if (name === 'title') {
            meta.title = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'subject') {
            meta.subject = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'description') {
            meta.description = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'category') {
            meta.category = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'language') {
            meta.language = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'created') {
            meta.created = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'modified') {
            meta.modified = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'lastModifiedBy') {
            meta.lastModifiedBy = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'keywords') {
            meta.keywords = stringItems(ctx, arrayItems(ctx, child, memberPath(path, name)), memberPath(path, name));
            continue;
        }

        if (name === 'authors') {
            meta.authors = stringItems(ctx, arrayItems(ctx, child, memberPath(path, name)), memberPath(path, name));
            continue;
        }

        if (name === 'revision') {
            meta.revision = intMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'custom') {
            if (child === null || child.kind !== 'object') {
                ctx.note(CODE.typeMismatch, 'the property at ' + memberPath(path, name) + ' is not a JSON object.', memberPath(path, name));
                continue;
            }

            for (const [customName, customValue] of (child as DomObject).members) {
                if (customValue.kind === 'string') {
                    meta.custom.push({ name: customName, kind: 'text', value: (customValue as DomString).value });
                    continue;
                }

                if (customValue.kind === 'number') {
                    meta.custom.push({ name: customName, kind: 'number', value: (customValue as DomNumber).lexeme });
                    continue;
                }

                if (customValue.kind === 'boolean') {
                    meta.custom.push({ name: customName, kind: 'boolean', value: (customValue as DomBool).value ? 'true' : 'false' });
                    continue;
                }

                ctx.note(CODE.typeMismatch, 'the value at ' + memberPath(path, name) + '.' + customName + ' is not a string, number or boolean.', memberPath(path, name) + '.' + customName);
            }

            continue;
        }

        ctx.noteUnrepresentable(name, path);
    }

    return meta;
}

function bindSettings(ctx: BindContext, value: DomValue | null, path: string): SettingsModel | null {
    if (value === null) {
        return null;
    }

    if (value.kind !== 'object') {
        ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a JSON object.', path);
        return null;
    }

    const settings: SettingsModel = {
        defaultLanguage: '', direction: '', defaultTabStop: null, trackRevisions: false,
        evenAndOddHeaders: false, mirrorMargins: false, extensions: [], x: null, unknown: null,
    };

    const unknown = new Map<string, DomValue>();
    const declarations: ExtensionDeclaration[] = [];

    for (const [name, child] of (value as DomObject).members) {
        if (name === 'defaultLanguage') {
            settings.defaultLanguage = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'direction') {
            settings.direction = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'defaultTabStop') {
            settings.defaultTabStop = lengthMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'trackRevisions') {
            settings.trackRevisions = boolMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'evenAndOddHeaders') {
            settings.evenAndOddHeaders = boolMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'mirrorMargins') {
            settings.mirrorMargins = boolMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'extensions') {
            for (let index = 0; index < arrayItems(ctx, child, memberPath(path, name)).length; index += 1) {
                const holder = arrayItems(ctx, child, memberPath(path, name))[index];
                const at = elementPath(memberPath(path, name), index);
                const declaration: ExtensionDeclaration = { name: '', schema: '', version: '' };

                if (holder.kind === 'object') {
                    for (const [memberName, memberValue] of (holder as DomObject).members) {
                        if (memberName === 'name') {
                            declaration.name = textMember(ctx, memberValue, memberPath(at, memberName));
                            continue;
                        }

                        if (memberName === 'schema') {
                            declaration.schema = textMember(ctx, memberValue, memberPath(at, memberName));
                            continue;
                        }

                        if (memberName === 'version') {
                            declaration.version = textMember(ctx, memberValue, memberPath(at, memberName));
                            continue;
                        }

                        ctx.noteUnrepresentable(memberName, at);
                    }
                } else {
                    ctx.note(CODE.typeMismatch, 'the element at ' + at + ' is not a JSON object.', at);
                }

                declarations.push(declaration);
            }

            continue;
        }

        if (name === 'x') {
            settings.x = bindExtensionCarrier(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'notes' || name === 'hyphenation' || name === 'eastAsian' || name === 'compat') {
            ctx.note(CODE.unsupportedCapability, 'the ' + boundedKey(name) + ' settings field belongs to a later milestone, so the document is refused rather than opened without it.', path);
            continue;
        }

        preserveOrRefuse(ctx, name, child, path, unknown, null);
    }

    settings.extensions = declarations;
    settings.unknown = unknown.size > 0 ? unknown : null;
    return settings;
}

function bindStyleDefinition(ctx: BindContext, value: DomValue, path: string): StyleDefinitionModel {
    const style: StyleDefinitionModel = {
        type: '', name: '', builtin: '', basedOn: null, next: null, link: null, hidden: false,
        quick: false, priority: 0, marks: [], format: null, tableFormat: null, listFormat: null,
        conditions: null, x: null, unknown: null,
    };

    if (value.kind !== 'object') {
        ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a JSON object.', path);
        return style;
    }

    const unknown = new Map<string, DomValue>();
    const marks: MarkModel[] = [];
    let formatValue: DomValue | null = null;

    for (const [name, child] of (value as DomObject).members) {
        if (name === 'type') {
            style.type = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'name') {
            style.name = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'builtin') {
            style.builtin = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'basedOn') {
            style.basedOn = textOrNullMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'next') {
            style.next = textOrNullMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'link') {
            style.link = textOrNullMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'hidden') {
            style.hidden = boolMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'quick') {
            style.quick = boolMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'priority') {
            style.priority = intMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'marks') {
            for (let index = 0; index < arrayItems(ctx, child, memberPath(path, name)).length; index += 1) {
                const holder = arrayItems(ctx, child, memberPath(path, name))[index];
                marks.push(bindMark(ctx, holder, elementPath(memberPath(path, name), index)));
            }

            continue;
        }

        if (name === 'format') {
            formatValue = child;
            continue;
        }

        if (name === 'tableFormat') {
            style.tableFormat = bindTableFormat(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'listFormat') {
            style.listFormat = bindListFormat(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'conditions') {
            style.conditions = bindStyleConditions(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'x') {
            style.x = bindExtensionCarrier(ctx, child, memberPath(path, name));
            continue;
        }

        preserveOrRefuse(ctx, name, child, path, unknown, null);
    }

    // One property name covers three holders, so the kind decides which one the shape belongs to.
    if (formatValue !== null) {
        if (style.type === 'table') {
            style.tableFormat = bindTableFormat(ctx, formatValue, path + '.format');
        } else if (style.type === 'list') {
            style.listFormat = bindListFormat(ctx, formatValue, path + '.format');
        } else {
            style.format = bindParagraphFormat(ctx, formatValue, path + '.format');
        }
    }

    style.marks = marks;
    style.unknown = unknown.size > 0 ? unknown : null;
    return style;
}

function bindStyleConditions(ctx: BindContext, value: DomValue | null, path: string): StyleConditionsModel | null {
    if (value === null) {
        return null;
    }

    if (value.kind !== 'object') {
        ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a JSON object.', path);
        return null;
    }

    const conditions: StyleConditionsModel = {
        firstRow: null, lastRow: null, firstCol: null, lastCol: null, bandedRows: null,
        bandedCols: null, topLeft: null, topRight: null, bottomLeft: null, bottomRight: null,
    };

    for (const [name, child] of (value as DomObject).members) {
        if (name === 'firstRow') {
            conditions.firstRow = bindStyleCondition(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'lastRow') {
            conditions.lastRow = bindStyleCondition(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'firstCol') {
            conditions.firstCol = bindStyleCondition(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'lastCol') {
            conditions.lastCol = bindStyleCondition(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'bandedRows') {
            conditions.bandedRows = bindStyleCondition(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'bandedCols') {
            conditions.bandedCols = bindStyleCondition(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'topLeft') {
            conditions.topLeft = bindStyleCondition(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'topRight') {
            conditions.topRight = bindStyleCondition(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'bottomLeft') {
            conditions.bottomLeft = bindStyleCondition(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'bottomRight') {
            conditions.bottomRight = bindStyleCondition(ctx, child, memberPath(path, name));
            continue;
        }

        ctx.noteUnrepresentable(name, path);
    }

    return conditions;
}

function bindStyleCondition(ctx: BindContext, value: DomValue, path: string): StyleConditionModel {
    const condition: StyleConditionModel = { marks: [], format: null, background: null, borders: null, unknown: null };

    if (value.kind !== 'object') {
        ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a JSON object.', path);
        return condition;
    }

    const unknown = new Map<string, DomValue>();
    const marks: MarkModel[] = [];

    for (const [name, child] of (value as DomObject).members) {
        if (name === 'marks') {
            for (let index = 0; index < arrayItems(ctx, child, memberPath(path, name)).length; index += 1) {
                const holder = arrayItems(ctx, child, memberPath(path, name))[index];
                marks.push(bindMark(ctx, holder, elementPath(memberPath(path, name), index)));
            }

            continue;
        }

        if (name === 'format') {
            condition.format = bindParagraphFormat(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'background') {
            condition.background = colorMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'borders') {
            condition.borders = bindTableBorders(ctx, child, memberPath(path, name));
            continue;
        }

        preserveOrRefuse(ctx, name, child, path, unknown, null);
    }

    condition.marks = marks;
    condition.unknown = unknown.size > 0 ? unknown : null;
    return condition;
}

function bindStylesCatalog(ctx: BindContext, value: DomValue | null, path: string): StylesCatalogModel | null {
    if (value === null) {
        return null;
    }

    if (value.kind !== 'object') {
        ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a JSON object.', path);
        return null;
    }

    const catalog: StylesCatalogModel = { defaults: null, items: new Map<string, StyleDefinitionModel>() };

    for (const [name, child] of (value as DomObject).members) {
        if (name === 'defaults') {
            catalog.defaults = bindStyleDefaults(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'items') {
            if (child === null || child.kind !== 'object') {
                ctx.note(CODE.typeMismatch, 'the property at ' + memberPath(path, name) + ' is not a JSON object.', memberPath(path, name));
                continue;
            }

            for (const [key, definition] of (child as DomObject).members) {
                catalog.items.set(key, bindStyleDefinition(ctx, definition, memberPath(memberPath(path, name), key)));
            }

            continue;
        }

        ctx.noteUnrepresentable(name, path);
    }

    return catalog;
}

function bindStyleDefaults(ctx: BindContext, value: DomValue | null, path: string): StyleDefaultsModel {
    const defaults: StyleDefaultsModel = { format: null, marks: [], unknown: null };

    if (value === null) {
        return defaults;
    }

    if (value.kind !== 'object') {
        ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a JSON object.', path);
        return defaults;
    }

    const unknown = new Map<string, DomValue>();
    const marks: MarkModel[] = [];

    for (const [name, child] of (value as DomObject).members) {
        if (name === 'format') {
            defaults.format = bindParagraphFormat(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'marks') {
            for (let index = 0; index < arrayItems(ctx, child, memberPath(path, name)).length; index += 1) {
                const holder = arrayItems(ctx, child, memberPath(path, name))[index];
                marks.push(bindMark(ctx, holder, elementPath(memberPath(path, name), index)));
            }

            continue;
        }

        preserveOrRefuse(ctx, name, child, path, unknown, null);
    }

    defaults.marks = marks;
    defaults.unknown = unknown.size > 0 ? unknown : null;
    return defaults;
}

function bindNumberingRegistry(ctx: BindContext, value: DomValue | null, path: string): Map<string, NumberingDefinitionModel> | null {
    if (value === null) {
        return null;
    }

    if (value.kind !== 'object') {
        ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a JSON object.', path);
        return null;
    }

    const registry = new Map<string, NumberingDefinitionModel>();

    for (const [key, definition] of (value as DomObject).members) {
        registry.set(key, bindNumberingDefinition(ctx, definition, memberPath(path, key)));
    }

    return registry;
}

function bindNumberingDefinition(ctx: BindContext, value: DomValue, path: string): NumberingDefinitionModel {
    const definition: NumberingDefinitionModel = { multiLevel: false, levels: [], x: null, unknown: null };

    if (value.kind !== 'object') {
        ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a JSON object.', path);
        return definition;
    }

    const unknown = new Map<string, DomValue>();

    for (const [name, child] of (value as DomObject).members) {
        if (name === 'multiLevel') {
            definition.multiLevel = boolMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'levels') {
            for (let index = 0; index < arrayItems(ctx, child, memberPath(path, name)).length; index += 1) {
                const holder = arrayItems(ctx, child, memberPath(path, name))[index];
                definition.levels.push(bindNumberingLevel(ctx, holder, elementPath(memberPath(path, name), index)));
            }

            continue;
        }

        if (name === 'x') {
            definition.x = bindExtensionCarrier(ctx, child, memberPath(path, name));
            continue;
        }

        preserveOrRefuse(ctx, name, child, path, unknown, null);
    }

    definition.unknown = unknown.size > 0 ? unknown : null;
    return definition;
}

function bindNumberingLevel(ctx: BindContext, value: DomValue, path: string): NumberingLevelModel {
    const level: NumberingLevelModel = {
        level: 0, format: '', text: '', start: null, suffix: '', restartAfter: null,
        indent: null, marks: [], x: null, unknown: null,
    };

    if (value.kind !== 'object') {
        ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a JSON object.', path);
        return level;
    }

    const unknown = new Map<string, DomValue>();
    const marks: MarkModel[] = [];

    for (const [name, child] of (value as DomObject).members) {
        if (name === 'level') {
            level.level = intMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'format') {
            level.format = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'text') {
            level.text = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'start') {
            level.start = intOrNullMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'suffix') {
            level.suffix = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'restartAfter') {
            level.restartAfter = intOrNullMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'indent') {
            level.indent = bindParagraphIndent(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'marks') {
            for (let index = 0; index < arrayItems(ctx, child, memberPath(path, name)).length; index += 1) {
                const holder = arrayItems(ctx, child, memberPath(path, name))[index];
                marks.push(bindMark(ctx, holder, elementPath(memberPath(path, name), index)));
            }

            continue;
        }

        if (name === 'x') {
            level.x = bindExtensionCarrier(ctx, child, memberPath(path, name));
            continue;
        }

        preserveOrRefuse(ctx, name, child, path, unknown, null);
    }

    level.marks = marks;
    level.unknown = unknown.size > 0 ? unknown : null;
    return level;
}

function bindNumberingInstances(ctx: BindContext, value: DomValue | null, path: string): Map<string, NumberingInstanceModel> | null {
    if (value === null) {
        return null;
    }

    if (value.kind !== 'object') {
        ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a JSON object.', path);
        return null;
    }

    const registry = new Map<string, NumberingInstanceModel>();

    for (const [key, instance] of (value as DomObject).members) {
        registry.set(key, bindNumberingInstance(ctx, instance, memberPath(path, key)));
    }

    return registry;
}

function bindNumberingInstance(ctx: BindContext, value: DomValue, path: string): NumberingInstanceModel {
    const instance: NumberingInstanceModel = { numberingId: null, x: null, unknown: null };

    if (value.kind !== 'object') {
        ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a JSON object.', path);
        return instance;
    }

    const unknown = new Map<string, DomValue>();

    for (const [name, child] of (value as DomObject).members) {
        if (name === 'numberingId') {
            instance.numberingId = textOrNullMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'x') {
            instance.x = bindExtensionCarrier(ctx, child, memberPath(path, name));
            continue;
        }

        preserveOrRefuse(ctx, name, child, path, unknown, null);
    }

    instance.unknown = unknown.size > 0 ? unknown : null;
    return instance;
}

function bindResources(ctx: BindContext, value: DomValue | null, path: string): Map<string, ResourceDescriptorModel> | null {
    if (value === null) {
        return null;
    }

    if (value.kind !== 'object') {
        ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a JSON object.', path);
        return null;
    }

    const registry = new Map<string, ResourceDescriptorModel>();

    for (const [key, descriptor] of (value as DomObject).members) {
        registry.set(key, bindResourceDescriptor(ctx, descriptor, memberPath(path, key)));
    }

    return registry;
}

function bindResourceDescriptor(ctx: BindContext, value: DomValue, path: string): ResourceDescriptorModel {
    const descriptor: ResourceDescriptorModel = {
        kind: '', image: null, font: null, file: null, source: null, x: null, unknown: null,
    };

    if (value.kind !== 'object') {
        ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a JSON object.', path);
        return descriptor;
    }

    const unknown = new Map<string, DomValue>();
    let mediaType = '';
    let width: number | null = null;
    let height: number | null = null;
    let dpi: number | null = null;
    let sha256 = '';
    let bytes: string | null = null;
    let family = '';
    let postscriptName = '';
    let embedded = false;
    let subset = false;
    let format = '';
    let toUnicode = false;
    let substitute = '';
    let name = '';

    for (const [memberName, child] of (value as DomObject).members) {
        if (memberName === 'kind') {
            descriptor.kind = textMember(ctx, child, memberPath(path, memberName));
            continue;
        }

        if (memberName === 'mediaType') {
            mediaType = textMember(ctx, child, memberPath(path, memberName));
            continue;
        }

        if (memberName === 'width') {
            width = pixelMember(ctx, child, memberPath(path, memberName));
            continue;
        }

        if (memberName === 'height') {
            height = pixelMember(ctx, child, memberPath(path, memberName));
            continue;
        }

        if (memberName === 'dpi') {
            dpi = intOrNullMember(ctx, child, memberPath(path, memberName));
            continue;
        }

        if (memberName === 'sha256') {
            sha256 = textMember(ctx, child, memberPath(path, memberName));
            continue;
        }

        if (memberName === 'bytes') {
            bytes = byteMember(ctx, child, memberPath(path, memberName));
            continue;
        }

        if (memberName === 'family') {
            family = textMember(ctx, child, memberPath(path, memberName));
            continue;
        }

        if (memberName === 'postscriptName') {
            postscriptName = textMember(ctx, child, memberPath(path, memberName));
            continue;
        }

        if (memberName === 'embedded') {
            embedded = boolMember(ctx, child, memberPath(path, memberName));
            continue;
        }

        if (memberName === 'subset') {
            subset = boolMember(ctx, child, memberPath(path, memberName));
            continue;
        }

        if (memberName === 'format') {
            format = textMember(ctx, child, memberPath(path, memberName));
            continue;
        }

        if (memberName === 'toUnicode') {
            toUnicode = boolMember(ctx, child, memberPath(path, memberName));
            continue;
        }

        if (memberName === 'substitute') {
            substitute = textMember(ctx, child, memberPath(path, memberName));
            continue;
        }

        if (memberName === 'name') {
            name = textMember(ctx, child, memberPath(path, memberName));
            continue;
        }

        if (memberName === 'source') {
            descriptor.source = bindResourceSource(ctx, child, memberPath(path, memberName));
            continue;
        }

        if (memberName === 'x') {
            descriptor.x = bindExtensionCarrier(ctx, child, memberPath(path, memberName));
            continue;
        }

        preserveOrRefuse(ctx, memberName, child, path, unknown, null);
    }

    const members = (value as DomObject).members;

    // The draft writes a resource's kind-specific fields flat beside kind, so the reader groups them into
    // the descriptor the accepted model names. A descriptor exists only when one of its own fields was
    // authored; mediaType is the one name two kinds share, so it belongs to the declared kind and still
    // builds the other descriptor, which is what lets the model's ownership rules report the mismatch.
    const imageAuthored = members.has('width') || members.has('height') || members.has('dpi')
        || members.has('sha256') || members.has('bytes');
    const fontAuthored = members.has('family') || members.has('postscriptName') || members.has('embedded')
        || members.has('subset') || members.has('format') || members.has('toUnicode') || members.has('substitute');
    const fileAuthored = members.has('name');
    const mediaTypeAuthored = members.has('mediaType');
    const kindIsFile = descriptor.kind === 'file';
    const kindIsImage = descriptor.kind === 'image';

    if (imageAuthored || (mediaTypeAuthored && !kindIsFile)) {
        descriptor.image = { mediaType, width, height, dpi, sha256, bytes, unknown: null };
    }

    if (fontAuthored) {
        descriptor.font = { mediaType: '', family, postscriptName, embedded, subset, format, toUnicode, substitute, unknown: null };
    }

    if (fileAuthored || (mediaTypeAuthored && !kindIsImage)) {
        descriptor.file = { mediaType, name, unknown: null };
    }

    descriptor.unknown = unknown.size > 0 ? unknown : null;
    return descriptor;
}

function bindResourceSource(ctx: BindContext, value: DomValue | null, path: string): ResourceSourceModel | null {
    if (value === null) {
        return null;
    }

    if (value.kind !== 'object') {
        ctx.note(CODE.typeMismatch, 'the property at ' + path + ' is not a JSON object.', path);
        return null;
    }

    const source: ResourceSourceModel = { kind: '', data: '', href: '', storageId: '', path: '', unknown: null };
    const unknown = new Map<string, DomValue>();

    for (const [name, child] of (value as DomObject).members) {
        if (name === 'kind') {
            source.kind = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'data') {
            source.data = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'href') {
            source.href = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'storageId') {
            source.storageId = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        if (name === 'path') {
            source.path = textMember(ctx, child, memberPath(path, name));
            continue;
        }

        preserveOrRefuse(ctx, name, child, path, unknown, null);
    }

    source.unknown = unknown.size > 0 ? unknown : null;
    return source;
}

// ---------------------------------------------------------------------------
// The envelope decision, made before any content is bound. WebEditor v2 implements the canonical
// v2 profile only (ADR-007): a document that is not canonical v2 is refused with the draft's own
// vocabulary, never converted, and no read policy can ask for a transitional interpretation.
export function envelopeDecision(ctx: BindContext, root: DomObject): string {
    const schemaValue = root.members.get('schema');
    const versionValue = root.members.get('version');
    const layoutModeValue = root.members.get('layoutMode');

    const schema = schemaValue === undefined ? null : textMember(ctx, schemaValue, 'schema');

    if (schema === 'we-content') {
        ctx.note(CODE.migrationRequired, 'the schema we-content names a v1 document; the draft reports a migration rather than converting it.', 'schema');

        return CODE.migrationRequired;
    }

    if (schema === null) {
        ctx.note(CODE.envelopeConflict, 'schema must be djson for a v2 document.', 'schema');

        return CODE.envelopeConflict;
    }

    if (schema !== CANONICAL_SCHEMA) {
        ctx.note(CODE.envelopeConflict, 'schema must be djson for a v2 document.', 'schema');

        return CODE.envelopeConflict;
    }

    if (versionValue === undefined || versionValue === null || versionValue.kind !== 'number') {
        ctx.note(CODE.envelopeConflict, 'version must be a nonnegative number.', 'version');

        return CODE.envelopeConflict;
    }

    const version = Number((versionValue as DomNumber).lexeme);

    if (!Number.isInteger(version)) {
        ctx.note(CODE.envelopeConflict, 'version must be an integer major version; a fractional value is not a document version this contract defines.', 'version');

        return CODE.envelopeConflict;
    }

    if (version === 1) {
        ctx.note(CODE.migrationRequired, 'a version 1 document needs the v1 migration, which this milestone reports rather than performs.', 'version');

        return CODE.migrationRequired;
    }

    if (version > CANONICAL_VERSION) {
        ctx.note(CODE.unsupportedCapability, 'the document is written for a later major version than this milestone reads.', 'version');

        return CODE.unsupportedCapability;
    }

    if (version !== CANONICAL_VERSION) {
        ctx.note(CODE.envelopeConflict, 'version must be 2 for a canonical v2 document.', 'version');

        return CODE.envelopeConflict;
    }

    if (root.members.has('blocks')) {
        ctx.note(CODE.migrationRequired, 'top-level blocks is the v1 shorthand; the v2 form is sections[0].blocks, which this milestone reports rather than converts.', 'blocks');

        return CODE.migrationRequired;
    }

    if (root.members.has('pages')) {
        ctx.note(CODE.unsupportedCapability, 'positioned pages belong to fixed layout, which this milestone does not implement.', 'pages');

        return CODE.unsupportedCapability;
    }

    const sections = root.members.get('sections');

    if (sections === undefined || sections === null || sections.kind !== 'array') {
        ctx.note(CODE.envelopeConflict, 'a v2 flow document must carry a sections array; nothing was bound because there was no content to bind.', 'sections');

        return CODE.envelopeConflict;
    }

    // The draft gives layoutMode a default of flow, so an absent allowance is the canonical
    // layout rather a legacy fallback; the old top-level `layout` string is never read here.
    let layoutMode = CANONICAL_LAYOUT;

    if (layoutModeValue !== undefined && layoutModeValue !== null) {
        if (layoutModeValue.kind !== 'string') {
            ctx.note(CODE.envelopeConflict, 'layoutMode must be flow, paged or fixed.', 'layoutMode');

            return CODE.envelopeConflict;
        }

        layoutMode = (layoutModeValue as DomString).value;
    }

    if (LAYOUT_MODES.indexOf(layoutMode) < 0) {
        ctx.note(CODE.envelopeConflict, 'layoutMode must be flow, paged or fixed.', 'layoutMode');

        return CODE.envelopeConflict;
    }

    if (layoutMode !== CANONICAL_LAYOUT) {
        ctx.note(CODE.unsupportedCapability, 'the accepted model validates flow documents only, so ' + boundedKey(layoutMode) + ' layout is refused rather than approximated.', 'layoutMode');

        return CODE.unsupportedCapability;
    }

    for (const key of DEFERRED_ENVELOPE_KEYS) {
        if (root.members.has(key)) {
            ctx.note(CODE.unsupportedCapability, 'the ' + boundedKey(key) + ' envelope field belongs to a later milestone, so the document is refused rather than opened without it.', key);

            return CODE.unsupportedCapability;
        }
    }

    return '';
}

export function bindDocument(ctx: BindContext, root: DomObject): DocumentModel {
    const model: DocumentModel = {
        schema: CANONICAL_SCHEMA,
        version: CANONICAL_VERSION,
        minor: 0,
        layout: CANONICAL_LAYOUT,
        features: [],
        meta: {
            title: '', subject: '', description: '', category: '', language: '', created: '', modified: '',
            lastModifiedBy: '', keywords: [], authors: [], revision: 0, custom: [],
        },
        settings: null,
        styles: null,
        numbering: null,
        numberingInstances: null,
        resources: null,
        sections: [],
        x: null,
        unknown: null,
    };

    const unknown = new Map<string, DomValue>();

    for (const [name, child] of root.members) {
        if (name === 'schema') {
            // envelopeDecision already refused anything but the canonical identifier; the member
            // is consumed here only so it cannot also land in the unknown bag.
            continue;
        }

        if (name === 'version') {
            continue;
        }

        if (name === 'minor') {
            model.minor = intMember(ctx, child, name);
            continue;
        }

        if (name === 'layoutMode') {
            continue;
        }

        if (name === 'features') {
            model.features = stringItems(ctx, arrayItems(ctx, child, name), name);

            for (const feature of model.features) {
                if (DEFERRED_CAPABILITY_NAMES.indexOf(feature) >= 0) {
                    ctx.noteWarning(CODE.unsupportedCapability, 'the document declares the ' + boundedKey(feature) + ' capability, which this milestone does not implement; the declaration is kept and the document is opened.', name);
                }
            }

            continue;
        }

        if (name === 'meta') {
            model.meta = bindMeta(ctx, child, name);
            continue;
        }

        if (name === 'settings') {
            model.settings = bindSettings(ctx, child, name);
            continue;
        }

        if (name === 'styles') {
            model.styles = bindStylesCatalog(ctx, child, name);
            continue;
        }

        if (name === 'numbering') {
            model.numbering = bindNumberingRegistry(ctx, child, name);
            continue;
        }

        if (name === 'numberingInstances') {
            model.numberingInstances = bindNumberingInstances(ctx, child, name);
            continue;
        }

        if (name === 'resources') {
            model.resources = bindResources(ctx, child, name);
            continue;
        }

        if (name === 'sections') {
            const items = arrayItems(ctx, child, name);

            for (let index = 0; index < items.length; index += 1) {
                model.sections.push(bindSection(ctx, items[index], elementPath(name, index)));
            }

            continue;
        }

        if (name === 'x') {
            model.x = bindExtensionCarrier(ctx, child, name);
            continue;
        }

        preserveOrRefuse(ctx, name, child, '', unknown, null);
    }

    model.unknown = unknown.size > 0 ? unknown : null;
    return model;
}
