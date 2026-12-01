// The canonical M1 flow model. Every field that the pinned flow profile
// (urn:djson:schema:v2:r0.4:profile:m1-flow) can hold has a place here, and the three
// states a wire document can express - absent, authored, and authored-but-empty - are
// kept apart: strings and plain booleans read as absent when they are not authored,
// nullable booleans keep an authored false, and unknown content keeps its own bag.
//
// Editor session state (selection, history, derived indexes) is deliberately absent: it
// never enters a persisted document.

import { DomValue } from '../serialization/wire';

export type UnknownBag = Map<string, DomValue> | null;
export type ExtensionMap = Map<string, ExtensionPayload> | null;

export interface LengthValue {
    unit: 'pt' | 'percent';
    value: number;
}

export interface ColorValue {
    kind: 'auto' | 'hex' | 'theme';
    hex: string;
    theme: string;
    tint: number;
}

export interface ExtensionPayload {
    xml: string;
    json: DomValue | null;
    resourceId: string;
    modelHash: string;
    unknown: UnknownBag;
}

export interface ExtensionDeclaration {
    name: string;
    schema: string;
    version: string;
}

export interface MetaEntry {
    name: string;
    kind: string;
    value: string;
}

export interface MetaModel {
    title: string;
    subject: string;
    description: string;
    category: string;
    language: string;
    created: string;
    modified: string;
    lastModifiedBy: string;
    keywords: string[];
    authors: string[];
    revision: number;
    custom: MetaEntry[];
}

export interface SettingsModel {
    defaultLanguage: string;
    direction: string;
    defaultTabStop: LengthValue | null;
    trackRevisions: boolean;
    evenAndOddHeaders: boolean;
    mirrorMargins: boolean;
    extensions: ExtensionDeclaration[];
    x: ExtensionMap;
    unknown: UnknownBag;
}

export interface StyleDefaultsModel {
    format: ParagraphFormatModel | null;
    marks: MarkModel[];
    unknown: UnknownBag;
}

export interface StyleDefinitionModel {
    type: string;
    name: string;
    builtin: string;
    basedOn: string | null;
    next: string | null;
    link: string | null;
    hidden: boolean;
    quick: boolean;
    priority: number;
    marks: MarkModel[];
    format: ParagraphFormatModel | null;
    tableFormat: TableFormatModel | null;
    listFormat: ListFormatModel | null;
    conditions: StyleConditionsModel | null;
    x: ExtensionMap;
    unknown: UnknownBag;
}

export interface StyleConditionsModel {
    firstRow: StyleConditionModel | null;
    lastRow: StyleConditionModel | null;
    firstCol: StyleConditionModel | null;
    lastCol: StyleConditionModel | null;
    bandedRows: StyleConditionModel | null;
    bandedCols: StyleConditionModel | null;
    topLeft: StyleConditionModel | null;
    topRight: StyleConditionModel | null;
    bottomLeft: StyleConditionModel | null;
    bottomRight: StyleConditionModel | null;
}

export interface StyleConditionModel {
    marks: MarkModel[];
    format: ParagraphFormatModel | null;
    background: ColorValue | null;
    borders: TableBordersModel | null;
    unknown: UnknownBag;
}

export interface NumberingDefinitionModel {
    multiLevel: boolean;
    levels: NumberingLevelModel[];
    x: ExtensionMap;
    unknown: UnknownBag;
}

export interface NumberingLevelModel {
    level: number;
    format: string;
    text: string;
    start: number | null;
    suffix: string;
    restartAfter: number | null;
    indent: ParagraphIndentModel | null;
    marks: MarkModel[];
    x: ExtensionMap;
    unknown: UnknownBag;
}

export interface NumberingInstanceModel {
    numberingId: string | null;
    x: ExtensionMap;
    unknown: UnknownBag;
}

export interface ResourceDescriptorModel {
    kind: string;
    image: ImageResourceModel | null;
    font: FontResourceModel | null;
    file: FileResourceModel | null;
    source: ResourceSourceModel | null;
    x: ExtensionMap;
    unknown: UnknownBag;
}

export interface ImageResourceModel {
    mediaType: string;
    width: number | null;
    height: number | null;
    dpi: number | null;
    sha256: string;
    bytes: string | null;
    unknown: UnknownBag;
}

export interface FontResourceModel {
    mediaType: string;
    family: string;
    postscriptName: string;
    embedded: boolean;
    subset: boolean;
    format: string;
    toUnicode: boolean;
    substitute: string;
    unknown: UnknownBag;
}

export interface FileResourceModel {
    mediaType: string;
    name: string;
    unknown: UnknownBag;
}

export interface ResourceSourceModel {
    kind: string;
    data: string;
    href: string;
    storageId: string;
    path: string;
    unknown: UnknownBag;
}

export interface SectionModel {
    id: string;
    sectionBreak: string;
    blocks: BlockModel[];
    x: ExtensionMap;
    unknown: UnknownBag;
}

export interface BlockModel {
    id: string;
    type: string;
    styleId: string | null;
    kind: string;
    name: string;
    hidden: boolean;
    protected: boolean;
    description: string;
    fallback: string;
    level: number;
    quoteStyle: string;
    quoteCitation: string;
    codeLanguage: string;
    showLineNumbers: boolean;
    wrap: boolean;
    ordered: boolean;
    numberingId: string | null;
    numberingInstanceId: string | null;
    start: number | null;
    restart: boolean;
    content: InlineItemModel[];
    items: ListItemModel[];
    columns: TableColumnModel[];
    rows: TableRowModel[];
    blocks: BlockModel[];
    format: ParagraphFormatModel | null;
    tableFormat: TableFormatModel | null;
    listFormat: ListFormatModel | null;
    layout: BlockLayoutModel | null;
    image: ImagePlacementModel | null;
    x: ExtensionMap;
    unknown: UnknownBag;
}

export interface InlineItemModel {
    type: string;
    text: string;
    kind: string;
    clear: string;
    noteId: string;
    description: string;
    marks: MarkModel[];
    image: ImagePlacementModel | null;
    x: ExtensionMap;
    unknown: UnknownBag;
}

export interface MarkModel {
    type: string;
    style: string;
    double: boolean;
    href: string;
    title: string;
    target: string;
    value: ColorValue | null;
    styleId: string | null;
    description: string;
    x: ExtensionMap;
    unknown: UnknownBag;
}

export interface ListItemModel {
    id: string;
    blocks: BlockModel[];
    checked: boolean | null;
    x: ExtensionMap;
    unknown: UnknownBag;
}

export interface TableRowModel {
    id: string;
    header: boolean;
    height: LengthValue | null;
    heightRule: string;
    cantSplit: boolean;
    cells: TableCellModel[];
    x: ExtensionMap;
    unknown: UnknownBag;
}

export interface TableColumnModel {
    width: LengthValue | null;
}

export interface TableCellModel {
    id: string;
    blocks: BlockModel[];
    colSpan: number;
    rowSpan: number;
    header: boolean;
    background: ColorValue | null;
    vAlign: string;
    borders: TableBordersModel | null;
    padding: TablePaddingModel | null;
    width: LengthValue | null;
    direction: string;
    noWrap: boolean;
    x: ExtensionMap;
    unknown: UnknownBag;
}

export interface ParagraphFormatModel {
    align: string;
    indent: ParagraphIndentModel | null;
    spacing: ParagraphSpacingModel | null;
    keepNext: boolean | null;
    keepLines: boolean | null;
    pageBreakBefore: boolean | null;
    outlineLevel: number;
    direction: string;
    numbering: StyleNumberingModel | null;
}

export interface ParagraphIndentModel {
    left: LengthValue | null;
    right: LengthValue | null;
    firstLine: LengthValue | null;
    hanging: LengthValue | null;
}

export interface ParagraphSpacingModel {
    before: LengthValue | null;
    after: LengthValue | null;
    line: number | null;
    lineRule: string;
    beforeAuto: boolean | null;
    afterAuto: boolean | null;
}

export interface StyleNumberingModel {
    numberingId: string;
    level: number;
}

export interface TableFormatModel {
    cellPadding: TablePaddingModel | null;
    borders: TableBordersModel | null;
    cellSpacing: LengthValue | null;
    look: TableLookModel | null;
    direction: string;
    tableLayout: string;
}

export interface TablePaddingModel {
    all: LengthValue | null;
    top: LengthValue | null;
    right: LengthValue | null;
    bottom: LengthValue | null;
    left: LengthValue | null;
}

export interface TableBordersModel {
    top: TableBorderModel | null;
    right: TableBorderModel | null;
    bottom: TableBorderModel | null;
    left: TableBorderModel | null;
    insideH: TableBorderModel | null;
    insideV: TableBorderModel | null;
    all: TableBorderModel | null;
}

export interface TableBorderModel {
    style: string;
    width: LengthValue | null;
    color: ColorValue | null;
}

export interface TableLookModel {
    firstRow: boolean | null;
    lastRow: boolean | null;
    firstColumn: boolean | null;
    lastColumn: boolean | null;
    bandedRows: boolean | null;
    bandedColumns: boolean | null;
    topLeft: boolean | null;
    topRight: boolean | null;
    bottomLeft: boolean | null;
    bottomRight: boolean | null;
}

export interface ListFormatModel {
    numberFormat: string;
}

export interface BlockLayoutModel {
    width: LengthValue | null;
    height: LengthValue | null;
    align: string;
    margin: LengthValue | null;
    display: string;
}

export interface ImagePlacementModel {
    resourceId: string;
    alt: string;
    title: string;
    decorative: boolean;
    behindText: boolean;
    flip: string;
    wrap: string;
    rotation: number;
    size: ImageSizeModel | null;
    crop: ImageCropModel | null;
    anchor: ImageAnchorModel | null;
    border: TableBorderModel | null;
    href: string;
    unknown: UnknownBag;
}

export interface ImageSizeModel {
    width: LengthValue | null;
    height: LengthValue | null;
}

export interface ImageCropModel {
    left: LengthValue | null;
    top: LengthValue | null;
    right: LengthValue | null;
    bottom: LengthValue | null;
}

export interface ImageAnchorModel {
    to: string;
    hAlign: string;
    vAlign: string;
    x: LengthValue | null;
    y: LengthValue | null;
}

// The canonical v2 envelope the whole engine is built around. The declared types are a
// compile-time guard only: a model can be assembled at runtime (or reach the engine through an
// untyped host boundary), so every public entry point re-checks these values with
// rejectNonCanonicalEnvelope before it trusts or emits them.
export const CANONICAL_SCHEMA = 'djson';
export const CANONICAL_VERSION = 2;
export const CANONICAL_LAYOUT = 'flow';

export interface DocumentModel {
    schema: 'djson';
    version: 2;
    minor: number;
    layout: 'flow';
    features: string[];
    meta: MetaModel;
    settings: SettingsModel | null;
    styles: StylesCatalogModel | null;
    numbering: Map<string, NumberingDefinitionModel> | null;
    numberingInstances: Map<string, NumberingInstanceModel> | null;
    resources: Map<string, ResourceDescriptorModel> | null;
    sections: SectionModel[];
    x: ExtensionMap;
    unknown: UnknownBag;
}

export interface StylesCatalogModel {
    defaults: StyleDefaultsModel | null;
    items: Map<string, StyleDefinitionModel>;
}
