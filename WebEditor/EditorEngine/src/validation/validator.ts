// Structural and semantic validation of the canonical flow model, plus the capability
// findings that separate a supported document from an accepted one. The rules, codes,
// severities and messages follow the pinned DocumentPlatform contract; validation never
// mutates the model, never rewrites an ID and never recovers a dangling reference.
//
// Syntax is not checked here: the wire layer already proved the input was well-formed
// JSON with valid Unicode before anything was bound.

import { Finding, SEVERITY_ERROR, SEVERITY_WARNING, boundedKey, boundedPath } from './diagnostics';
import { ModelLimits, defaultModelLimits, rejectInvalidModelSettings } from './limits';
import { isWithinRawJsonBounds } from '../model/numeric';
import { DomValue } from '../serialization/wire';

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
    CANONICAL_SCHEMA, CANONICAL_VERSION, CANONICAL_LAYOUT,
} from '../model/kinds';

// ---------------------------------------------------------------------------
// Small vocabularies and shape predicates the rules ask repeatedly.

const KEY_MAX = 64;

function isNodeId(value: string): boolean {
    if (value.length < 1 || value.length > KEY_MAX) {
        return false;
    }

    for (const character of value) {
        if (!isNodeIdCharacter(character)) {
            return false;
        }
    }

    return true;
}

function isNodeIdCharacter(character: string): boolean {
    return (
        (character >= 'a' && character <= 'z')
        || (character >= 'A' && character <= 'Z')
        || (character >= '0' && character <= '9')
        || character === '_'
        || character === '-'
        || character === '.'
        || character === ':'
    );
}

// An identifier as the draft spells it: a letter, then letters and digits only. Table borders and
// list number formats both ask for one, and neither vocabulary is enumerated by the draft.
function isIdentifier(name: string): boolean {
    if (name.length === 0) {
        return false;
    }

    const first = name[0];

    if (!((first >= 'a' && first <= 'z') || (first >= 'A' && first <= 'Z'))) {
        return false;
    }

    for (let index = 1; index < name.length; index += 1) {
        const character = name[index];

        if ((character >= 'a' && character <= 'z') || (character >= 'A' && character <= 'Z') || (character >= '0' && character <= '9')) {
            continue;
        }

        return false;
    }

    return true;
}

function isExtensionName(name: string): boolean {
    return name.indexOf('ext:') === 0;
}

// ext:<vendor>.<name> with a non-empty vendor and a non-empty local name.
function isWellFormedExtensionName(name: string): boolean {
    if (!isExtensionName(name)) {
        return false;
    }

    let separator = -1;

    for (let index = 4; index < name.length; index += 1) {
        if (name[index] === '.') {
            separator = index;
            break;
        }
    }

    if (separator < 5 || separator === name.length - 1) {
        return false;
    }

    for (let index = 4; index < name.length; index += 1) {
        if (index === separator) {
            continue;
        }

        const character = name[index];

        if (
            (character >= 'a' && character <= 'z')
            || (character >= 'A' && character <= 'Z')
            || (character >= '0' && character <= '9')
            || character === '_'
            || character === '-'
        ) {
            continue;
        }

        return false;
    }

    return true;
}

const KNOWN_EXTENSION_NAMESPACES = ['docx', 'odt', 'pdf', 'html', 'layoutCache'];

function isVendorNamespace(name: string): boolean {
    if (KNOWN_EXTENSION_NAMESPACES.indexOf(name) >= 0) {
        return false;
    }

    let labels = 0;
    let labelLength = 0;

    for (let index = 0; index < name.length; index += 1) {
        const character = name[index];

        if (character === '.') {
            if (labelLength === 0) {
                return false;
            }

            labels += 1;
            labelLength = 0;
            continue;
        }

        const isLetter = (character >= 'a' && character <= 'z') || (character >= 'A' && character <= 'Z');
        const isDigit = character >= '0' && character <= '9';
        const isHyphen = character === '-';

        if (!isLetter && !isDigit && !isHyphen) {
            return false;
        }

        if (labelLength === 0 && !isLetter) {
            return false;
        }

        labelLength += 1;
    }

    if (labelLength === 0) {
        return false;
    }

    labels += 1;

    return labels >= 2;
}

function isKnownExtensionNamespace(name: string): boolean {
    return KNOWN_EXTENSION_NAMESPACES.indexOf(name) >= 0 || isVendorNamespace(name);
}

function isFiniteLength(length: LengthValue | null): boolean {
    return length !== null && Number.isFinite(length.value);
}

function isPoints(length: LengthValue | null): boolean {
    return length !== null && length.unit === 'pt';
}

function isPercent(length: LengthValue | null): boolean {
    return length !== null && length.unit === 'percent';
}

function isHexDigits(hex: string): boolean {
    if (hex.length !== 6 && hex.length !== 8) {
        return false;
    }

    for (const character of hex) {
        const isDigit = character >= '0' && character <= '9';
        const isLower = character >= 'a' && character <= 'f';
        const isUpper = character >= 'A' && character <= 'F';

        if (!isDigit && !isLower && !isUpper) {
            return false;
        }
    }

    return true;
}

const KNOWN_THEME_COLORS = [
    'dark1', 'light1', 'dark2', 'light2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6',
    'hyperlink', 'followedHyperlink',
];

function isColorWellFormed(color: ColorValue | null): boolean {
    if (color === null) {
        return false;
    }

    if (color.kind !== 'auto' && color.kind !== 'hex' && color.kind !== 'theme') {
        return false;
    }

    if (color.kind === 'hex') {
        return isHexDigits(color.hex) && color.theme === '';
    }

    if (color.kind === 'theme') {
        return (
            KNOWN_THEME_COLORS.indexOf(color.theme) >= 0
            && Number.isFinite(color.tint)
            && color.tint >= 0
            && color.tint <= 1
            && color.hex === ''
        );
    }

    return color.hex === '' && color.theme === '';
}

function isSha256Hex(value: string): boolean {
    if (value.length !== 64) {
        return false;
    }

    for (const character of value) {
        const isDigit = character >= '0' && character <= '9';
        const isLower = character >= 'a' && character <= 'f';

        if (!isDigit && !isLower) {
            return false;
        }
    }

    return true;
}

function isModelHashWellFormed(value: string): boolean {
    const colon = value.indexOf(':');

    if (colon <= 0 || colon === value.length - 1) {
        return false;
    }

    const algorithm = value.slice(0, colon);

    if (algorithm !== 'sha256' && algorithm !== 'sha1' && algorithm !== 'sha384' && algorithm !== 'sha512') {
        return false;
    }

    const digest = value.slice(colon + 1);

    if (digest.length % 2 !== 0) {
        return false;
    }

    for (const character of digest) {
        const isDigit = character >= '0' && character <= '9';
        const isLower = character >= 'a' && character <= 'f';

        if (!isDigit && !isLower) {
            return false;
        }
    }

    return true;
}

function isLanguageTag(value: string): boolean {
    if (value.length === 0) {
        return false;
    }

    let segmentStart = 0;
    let letterRuns = 0;

    for (let index = 0; index <= value.length; index += 1) {
        const isSeparator = index < value.length && value[index] === '-';

        if (!isSeparator && index !== value.length) {
            continue;
        }

        const length = index - segmentStart;

        if (length < 2 || length > 8) {
            return false;
        }

        for (let position = segmentStart; position < index; position += 1) {
            const character = value[position];

            if (!((character >= 'a' && character <= 'z') || (character >= 'A' && character <= 'Z'))) {
                return false;
            }
        }

        letterRuns += 1;
        segmentStart = index + 1;
    }

    return letterRuns <= 4;
}

function isIso8601Utc(value: string): boolean {
    if (value.length !== 20) {
        return false;
    }

    for (let index = 0; index < 20; index += 1) {
        const character = value[index];
        const isDigit = character >= '0' && character <= '9';

        if (index === 4 || index === 7) {
            if (character !== '-') {
                return false;
            }

            continue;
        }

        if (index === 10) {
            if (character !== 'T') {
                return false;
            }

            continue;
        }

        if (index === 13 || index === 16) {
            if (character !== ':') {
                return false;
            }

            continue;
        }

        if (index === 19) {
            if (character !== 'Z') {
                return false;
            }

            continue;
        }

        if (!isDigit) {
            return false;
        }
    }

    const month = Number.parseInt(value.slice(5, 7), 10);
    const day = Number.parseInt(value.slice(8, 10), 10);
    const hour = Number.parseInt(value.slice(11, 13), 10);
    const minute = Number.parseInt(value.slice(14, 16), 10);
    const second = Number.parseInt(value.slice(17, 19), 10);

    return month >= 1 && month <= 12 && day >= 1 && day <= 31 && hour <= 23 && minute <= 59 && second <= 59;
}

function countCodePoints(text: string): number {
    let count = 0;

    for (let index = 0; index < text.length; index += 1) {
        count += 1;

        const code = text.charCodeAt(index);

        if (code >= 0xd800 && code <= 0xdbff && index + 1 < text.length) {
            const next = text.charCodeAt(index + 1);

            if (next >= 0xdc00 && next <= 0xdfff) {
                index += 1;
            }
        }
    }

    return count;
}

function utf8LengthUpTo(text: string, stop: number): number {
    let bytes = 0;

    for (let index = 0; index < text.length; index += 1) {
        if (bytes >= stop) {
            return bytes;
        }

        const code = text.charCodeAt(index);

        if (code < 0x80) {
            bytes += 1;
        } else if (code < 0x800) {
            bytes += 2;
        } else if (code < 0x10000) {
            bytes += 3;
        } else {
            index += 1;
            bytes += 4;
        }
    }

    return bytes;
}

// ---------------------------------------------------------------------------
// Link policy: the approved schemes only, and never a fetch.

function isSchemeCharacter(name: string, end: number): boolean {
    if (end === 0) {
        return false;
    }

    for (let index = 0; index < end; index += 1) {
        const character = name[index];
        const isLetter = (character >= 'a' && character <= 'z') || (character >= 'A' && character <= 'Z');
        const isDigit = character >= '0' && character <= '9';
        const isPunctuation = character === '+' || character === '-' || character === '.';

        if (index === 0 ? !isLetter : !isLetter && !isDigit && !isPunctuation) {
            return false;
        }
    }

    return true;
}

function hasWellFormedEscapes(value: string): boolean {
    for (let index = 0; index < value.length; index += 1) {
        if (value[index] !== '%') {
            continue;
        }

        if (index + 2 >= value.length) {
            return false;
        }

        for (let digit = 1; digit <= 2; digit += 1) {
            if (!isHexDigit(value[index + digit])) {
                return false;
            }
        }

        index += 2;
    }

    return true;
}

function isHexDigit(character: string): boolean {
    return (character >= '0' && character <= '9') || (character >= 'a' && character <= 'f') || (character >= 'A' && character <= 'F');
}

function hasHttpAuthority(rest: string): boolean {
    if (rest.length < 2 || rest[0] !== '/' || rest[1] !== '/') {
        return false;
    }

    let authorityEnd = 2;

    for (let index = 2; index < rest.length; index += 1) {
        const character = rest[index];

        if (character === '/' || character === '?' || character === '#') {
            break;
        }

        authorityEnd = index + 1;
    }

    if (authorityEnd === 2) {
        return false;
    }

    for (let index = 2; index < authorityEnd; index += 1) {
        if (!isAuthorityCharacter(rest[index])) {
            return false;
        }
    }

    let hostStart = 2;

    for (let index = 2; index < authorityEnd; index += 1) {
        if (rest[index] === '@') {
            hostStart = index + 1;
        }
    }

    let hostEnd = authorityEnd;

    for (let index = hostStart; index < authorityEnd; index += 1) {
        if (rest[index] === ':') {
            hostEnd = index;
            break;
        }
    }

    if (hostEnd === hostStart) {
        return false;
    }

    let hasHostCharacter = false;

    for (let index = hostStart; index < hostEnd; index += 1) {
        if (isLetterOrDigit(rest[index])) {
            hasHostCharacter = true;
        }
    }

    if (!hasHostCharacter) {
        return false;
    }

    return hostEnd === authorityEnd || hasValidPort(rest, hostEnd + 1, authorityEnd);
}

function hasValidPort(value: string, start: number, end: number): boolean {
    if (start === end) {
        return false;
    }

    let port = 0;

    for (let index = start; index < end; index += 1) {
        const character = value[index];

        if (character < '0' || character > '9') {
            return false;
        }

        port = port * 10 + (character.charCodeAt(0) - 48);

        if (port > 65535) {
            return false;
        }
    }

    return port >= 1;
}

function isAuthorityCharacter(character: string): boolean {
    return (
        isLetterOrDigit(character)
        || character === '.'
        || character === '-'
        || character === '_'
        || character === ':'
        || character === '%'
        || character === '@'
        || character === '~'
    );
}

function isLetterOrDigit(character: string): boolean {
    return (character >= 'a' && character <= 'z') || (character >= 'A' && character <= 'Z') || (character >= '0' && character <= '9');
}

function hasTelTarget(rest: string): boolean {
    let hasDigit = false;

    for (let index = 0; index < rest.length; index += 1) {
        const character = rest[index];

        if (character >= '0' && character <= '9') {
            hasDigit = true;
            continue;
        }

        if (character !== '+' && character !== '-' && character !== '.') {
            return false;
        }
    }

    return hasDigit;
}

function isAllowedHref(href: string): boolean {
    if (href.length === 0) {
        return false;
    }

    let schemeEnd = -1;
    let firstSlash = -1;

    for (let index = 0; index < href.length; index += 1) {
        const character = href[index];

        if (character <= ' ' || character === '\u007f') {
            return false;
        }

        if (schemeEnd < 0 && character === ':') {
            schemeEnd = index;
        }

        if (firstSlash < 0 && character === '/') {
            firstSlash = index;
        }
    }

    if (schemeEnd < 0 || (firstSlash >= 0 && firstSlash < schemeEnd)) {
        if (href.length > 1 && href[0] === '/' && href[1] === '/') {
            return false;
        }

        return hasWellFormedEscapes(href);
    }

    if (!isSchemeCharacter(href, schemeEnd)) {
        return false;
    }

    const scheme = href.slice(0, schemeEnd).toLowerCase();

    if (scheme !== 'https' && scheme !== 'http' && scheme !== 'mailto' && scheme !== 'tel') {
        return false;
    }

    const rest = href.slice(schemeEnd + 1);

    if (rest.length === 0 || !hasWellFormedEscapes(rest)) {
        return false;
    }

    if (scheme === 'https' || scheme === 'http') {
        return hasHttpAuthority(rest);
    }

    if (scheme === 'tel') {
        return hasTelTarget(rest);
    }

    return true;
}

function isAbsoluteHttpAddress(href: string): boolean {
    if (href.length > 4096) {
        return false;
    }

    let schemeEnd = -1;

    for (let index = 0; index < href.length && index < 8; index += 1) {
        if (href[index] === ':') {
            schemeEnd = index;
            break;
        }
    }

    if (schemeEnd < 0) {
        return false;
    }

    const scheme = href.slice(0, schemeEnd);

    if (scheme !== 'https' && scheme !== 'http') {
        return false;
    }

    if (schemeEnd + 3 > href.length) {
        return false;
    }

    if (href[schemeEnd + 1] !== '/' || href[schemeEnd + 2] !== '/') {
        return false;
    }

    const hostStart = schemeEnd + 3;

    if (hostStart >= href.length) {
        return false;
    }

    let hostEnd = hostStart;

    while (hostEnd < href.length && href[hostEnd] !== '/' && href[hostEnd] !== '?' && href[hostEnd] !== '#') {
        hostEnd += 1;
    }

    for (let index = hostStart; index < hostEnd; index += 1) {
        const character = href[index];

        if (character <= ' ' || character === '\u007f') {
            return false;
        }
    }

    return hostEnd > hostStart;
}

// ---------------------------------------------------------------------------
// The pass itself.

const CODE = {
    envelopeUnsupported: 'validation.envelopeUnsupported',
    layoutUnsupported: 'validation.layoutUnsupported',
    featureUnknown: 'validation.featureUnknown',
    settingsInvalid: 'validation.settingsInvalid',
    languageInvalid: 'validation.languageInvalid',
    metaInvalid: 'validation.metaInvalid',
    sectionMissing: 'validation.sectionMissing',
    sectionBreakInvalid: 'validation.sectionBreakInvalid',
    idMalformed: 'validation.idMalformed',
    duplicateId: 'validation.duplicateId',
    blockTypeUnknown: 'validation.blockTypeUnknown',
    lengthInvalid: 'validation.lengthInvalid',
    colorInvalid: 'validation.colorInvalid',
    blockPayloadInvalid: 'validation.blockPayloadInvalid',
    headLevelInvalid: 'validation.headingLevelInvalid',
    quoteStyleInvalid: 'validation.quoteStyleInvalid',
    pageBreakKindInvalid: 'validation.pageBreakKindInvalid',
    opaqueInvalid: 'validation.opaqueInvalid',
    opaqueIncomplete: 'validation.opaqueIncomplete',
    capabilityDeferred: 'validation.capabilityDeferred',
    extensionUnknown: 'validation.extensionUnknown',
    extensionNameInvalid: 'validation.extensionNameInvalid',
    inlineTypeUnknown: 'validation.inlineTypeUnknown',
    inlineKindInvalid: 'validation.inlineKindInvalid',
    inlineNotAllowed: 'validation.inlineNotAllowed',
    inlineMarkUnsupported: 'validation.inlineMarkUnsupported',
    textEmpty: 'validation.textEmpty',
    textNewline: 'validation.textNewline',
    markDuplicate: 'validation.markDuplicate',
    markConflict: 'validation.markConflict',
    markPayloadInvalid: 'validation.markPayloadInvalid',
    markUnknown: 'validation.markUnknown',
    linkSchemeInvalid: 'validation.linkSchemeInvalid',
    formatInvalid: 'validation.formatInvalid',
    formatConflict: 'validation.formatConflict',
    layoutInvalid: 'validation.layoutInvalid',
    cycleDetected: 'validation.cycleDetected',
    listStartInvalid: 'validation.listStartInvalid',
    listFormatInvalid: 'validation.listFormatInvalid',
    numberFormatUnknown: 'validation.numberFormatUnknown',
    spanInvalid: 'validation.spanInvalid',
    tableSpanBeyondGrid: 'validation.tableSpanBeyondGrid',
    tableSpanBeyondRows: 'validation.tableSpanBeyondRows',
    tableSpanOverlap: 'validation.tableSpanOverlap',
    tableCellContentInvalid: 'validation.tableCellContentInvalid',
    tableRowHeightInvalid: 'validation.tableRowHeightInvalid',
    tableRowHeightRuleInvalid: 'validation.tableRowHeightRuleInvalid',
    tableCellAlignInvalid: 'validation.tableCellAlignInvalid',
    tableDirectionInvalid: 'validation.tableDirectionInvalid',
    tableLayoutModeInvalid: 'validation.tableLayoutModeInvalid',
    tableBorderInvalid: 'validation.tableBorderInvalid',
    tablePaddingConflict: 'validation.tablePaddingConflict',
    tableColumnsMissing: 'validation.tableColumnsMissing',
    styleTypeInvalid: 'validation.styleTypeInvalid',
    stylePayloadInvalid: 'validation.stylePayloadInvalid',
    styleKindMismatch: 'validation.styleKindMismatch',
    styleBuiltinUnknown: 'validation.styleBuiltinUnknown',
    styleBuiltinConflict: 'validation.styleBuiltinConflict',
    numberingFieldMisplaced: 'validation.numberingFieldMisplaced',
    numberingLevelInvalid: 'validation.numberingLevelInvalid',
    numberingSuffixInvalid: 'validation.numberingSuffixInvalid',
    numberingStartInvalid: 'validation.numberingStartInvalid',
    numberingInstanceMismatch: 'validation.numberingInstanceMismatch',
    numberingRestartInvalid: 'validation.numberingRestartInvalid',
    resourceKindInvalid: 'validation.resourceKindInvalid',
    resourcePayloadInvalid: 'validation.resourcePayloadInvalid',
    resourceSourceInvalid: 'validation.resourceSourceInvalid',
    resourceDataInvalid: 'validation.resourceDataInvalid',
    resourceSizeExceeded: 'validation.resourceSizeExceeded',
    resourceBytesMismatch: 'validation.resourceBytesMismatch',
    resourceUrlInvalid: 'validation.resourceUrlInvalid',
    resourceKindMismatch: 'validation.resourceKindMismatch',
    resourceMetadataMissing: 'validation.resourceMetadataMissing',
    resourceMetadataInvalid: 'validation.resourceMetadataInvalid',
    resourceDigestInvalid: 'validation.resourceDigestInvalid',
    imagePlacementInvalid: 'validation.imagePlacementInvalid',
    imageAltMissing: 'validation.imageAltMissing',
    extensionNamespaceInvalid: 'validation.extensionNamespaceInvalid',
    extensionPayloadInvalid: 'validation.extensionPayloadInvalid',
    extensionSizeExceeded: 'validation.extensionSizeExceeded',
    modelHashInvalid: 'validation.modelHashInvalid',
    unknownFieldInvalid: 'validation.unknownFieldInvalid',
    registryBudgetExceeded: 'validation.registryBudgetExceeded',
    payloadBudgetExceeded: 'validation.payloadBudgetExceeded',
    danglingReference: 'validation.dangling-reference',
    limitExceeded: 'validation.limit-exceeded',
};

const KNOWN_FEATURES = [
    'styles', 'sections', 'fields', 'notes', 'comments', 'tracked-changes', 'floating-objects',
    'fixed-layout', 'math', 'content-controls', 'east-asian',
];

const KNOWN_SECTION_BREAKS = ['nextPage', 'continuous', 'evenPage', 'oddPage', 'nextColumn'];

const KNOWN_BLOCK_TYPES = [
    'paragraph', 'heading', 'list', 'blockquote', 'code', 'table', 'image', 'horizontalRule', 'pageBreak', 'group', 'opaque',
];

const KNOWN_INLINE_TYPES = ['text', 'lineBreak', 'tab', 'image', 'noteRef', 'field', 'bookmark', 'symbol', 'math', 'contentControl', 'opaque'];

const DEFERRED_INLINE_TYPES = ['noteRef'];

const RESERVED_INLINE_TYPES = ['field', 'bookmark', 'symbol', 'math', 'contentControl'];

const KNOWN_MARK_TYPES = [
    'bold', 'italic', 'underline', 'strike', 'subscript', 'superscript', 'code', 'smallCaps', 'allCaps', 'hidden',
    'link', 'color', 'highlight', 'font', 'fontSize', 'letterSpacing', 'scale', 'position', 'language', 'direction',
    'style', 'comment', 'insertion', 'deletion', 'formatChange',
];

const PAYLOAD_VALIDATED_MARK_TYPES = [
    'bold', 'italic', 'underline', 'strike', 'subscript', 'superscript', 'code', 'smallCaps', 'allCaps', 'hidden',
    'link', 'color', 'highlight', 'style',
];

const BARE_MARK_TYPES = ['bold', 'italic', 'code', 'smallCaps', 'allCaps', 'hidden', 'subscript', 'superscript'];

const KNOWN_ALIGNMENTS = ['left', 'center', 'right', 'justify', 'distribute'];

const KNOWN_LINE_RULES = ['multiple', 'atLeast', 'exact'];

const KNOWN_DIRECTIONS = ['ltr', 'rtl'];

const KNOWN_BOX_ALIGNMENTS = ['left', 'center', 'right'];

const KNOWN_IMAGE_DISPLAYS = ['inline', 'small', 'medium', 'large', 'full'];

const KNOWN_QUOTE_STYLES = ['classic', 'soft', 'accent'];

const KNOWN_PAGE_BREAK_KINDS = ['page', 'column'];

const KNOWN_LINE_BREAK_KINDS = ['line', 'page', 'column'];

const KNOWN_LINE_BREAK_CLEARS = ['none', 'left', 'right', 'all'];

const KNOWN_TABLE_HEIGHT_RULES = ['atLeast', 'exact'];

const KNOWN_CELL_ALIGNMENTS = ['top', 'middle', 'bottom'];

const KNOWN_TABLE_LAYOUT_MODES = ['fixed', 'auto'];

const KNOWN_NUMBERING_SUFFIXES = ['tab', 'space', 'none'];

const KNOWN_NUMBER_FORMATS = ['decimal', 'lowerLetter', 'upperLetter', 'lowerRoman', 'upperRoman', 'bullet', 'none'];

const KNOWN_STYLE_TYPES = ['paragraph', 'character', 'table', 'list'];

const KNOWN_STYLE_BUILTINS = [
    'normal', 'title', 'subtitle', 'quote', 'intenseQuote', 'code', 'listParagraph', 'caption', 'footnoteText',
    'footnoteReference', 'header', 'footer', 'tocHeading', 'hyperlink', 'strong', 'emphasis', 'tableGrid',
];

const KNOWN_RESOURCE_KINDS = ['image', 'font', 'file'];

const KNOWN_SOURCE_KINDS = ['inline', 'url', 'storage', 'package'];

const KNOWN_FONT_FORMATS = ['truetype', 'opentype', 'cff', 'type1', 'type3', 'cid'];

const KNOWN_CUSTOM_KINDS = ['text', 'number', 'boolean'];

function isKnownStyleBuiltin(name: string): boolean {
    if (KNOWN_STYLE_BUILTINS.indexOf(name) >= 0) {
        return true;
    }

    for (const prefix of ['heading', 'toc']) {
        if (name.length === prefix.length + 1 && name.indexOf(prefix) === 0) {
            const digit = name[prefix.length];

            return digit >= '1' && digit <= '9';
        }
    }

    return false;
}

// Names a holder already models, so the same field cannot also appear in its unknown bag.
const MODELLED_NAMES: Record<string, string[]> = {
    document: ['schema', 'version', 'minor', 'layoutMode', 'features', 'meta', 'settings', 'styles', 'numbering', 'numberingInstances', 'resources', 'sections', 'x'],
    section: ['id', 'break', 'blocks', 'x'],
    block: [
        'id', 'type', 'styleId', 'kind', 'name', 'hidden', 'protected', 'description', 'fallback', 'level', 'quoteStyle',
        'quoteCitation', 'language', 'codeLanguage', 'showLineNumbers', 'wrap', 'ordered', 'numberingId', 'numberingInstanceId',
        'start', 'restart', 'content', 'items', 'columns', 'rows', 'blocks', 'format', 'tableFormat', 'listFormat', 'layout',
        'image', 'x',
    ],
    inline: ['type', 'text', 'kind', 'clear', 'noteId', 'description', 'marks', 'image', 'x'],
    mark: ['type', 'style', 'double', 'href', 'title', 'target', 'value', 'color', 'styleId', 'description', 'x'],
    list: ['id', 'blocks', 'checked', 'x'],
    row: ['id', 'header', 'height', 'heightRule', 'cantSplit', 'cells', 'x'],
    column: ['width'],
    cell: ['id', 'blocks', 'colSpan', 'rowSpan', 'header', 'background', 'vAlign', 'borders', 'padding', 'width', 'direction', 'noWrap', 'x'],
    style: ['type', 'name', 'builtin', 'basedOn', 'next', 'link', 'hidden', 'quick', 'priority', 'marks', 'format', 'tableFormat', 'listFormat', 'conditions', 'x'],
    defaults: ['format', 'marks', 'x'],
    condition: ['marks', 'format', 'background', 'borders', 'x'],
    numbering: ['multiLevel', 'levels', 'x'],
    numberingLevel: ['level', 'format', 'text', 'start', 'suffix', 'restartAfter', 'indent', 'marks', 'x'],
    numberingInstance: ['numberingId', 'x'],
    resource: ['kind', 'mediaType', 'width', 'height', 'dpi', 'sha256', 'bytes', 'family', 'postscriptName', 'embedded', 'subset', 'format', 'toUnicode', 'substitute', 'name', 'source', 'image', 'font', 'file', 'x'],
    source: ['kind', 'data', 'href', 'storageId', 'path', 'x'],
    settings: ['defaultLanguage', 'direction', 'defaultTabStop', 'trackRevisions', 'evenAndOddHeaders', 'mirrorMargins', 'extensions', 'x'],
    placement: ['resourceId', 'alt', 'title', 'decorative', 'behindText', 'flip', 'wrap', 'rotation', 'size', 'crop', 'anchor', 'border', 'href', 'link', 'x'],
    extension: ['xml', 'json', 'resourceId', 'modelHash', 'x'],
};

function isModelledName(holder: string, name: string): boolean {
    const names = MODELLED_NAMES[holder];

    return names !== undefined && names.indexOf(name) >= 0;
}

export class ValidationContext {
    readonly limits: ModelLimits;
    readonly maxDiagnostics: number;
    found: Finding[];
    truncated: boolean;
    seenIds: Set<string>;
    styleIds: Set<string>;
    paragraphStyleIds: Set<string>;
    characterStyleIds: Set<string>;
    listStyleIds: Set<string>;
    tableStyleIds: Set<string>;
    styleBuiltins: Set<string>;
    styleLinks: Set<string>;
    numberingIds: Set<string>;
    numberingLevels: Set<string>;
    numberingInstanceIds: Set<string>;
    numberingInstanceDefinitions: Map<string, string | null>;
    resourceIds: Set<string>;
    imageResourceIds: Set<string>;
    fontResourceIds: Set<string>;
    fileResourceIds: Set<string>;
    fontSubstitutes: Set<string>;
    registryUsed: number;
    registryAllowance: number;
    payloadUsed: number;
    payloadAllowance: number;
    budgetReported: boolean;
    payloadBudgetReported: boolean;

    constructor(limits: ModelLimits, maxDiagnostics: number) {
        this.limits = limits;
        this.maxDiagnostics = maxDiagnostics;
        this.found = [];
        this.truncated = false;
        this.seenIds = new Set<string>();
        this.styleIds = new Set<string>();
        this.paragraphStyleIds = new Set<string>();
        this.characterStyleIds = new Set<string>();
        this.listStyleIds = new Set<string>();
        this.tableStyleIds = new Set<string>();
        this.styleBuiltins = new Set<string>();
        this.styleLinks = new Set<string>();
        this.numberingIds = new Set<string>();
        this.numberingLevels = new Set<string>();
        this.numberingInstanceIds = new Set<string>();
        this.numberingInstanceDefinitions = new Map<string, string | null>();
        this.resourceIds = new Set<string>();
        this.imageResourceIds = new Set<string>();
        this.fontResourceIds = new Set<string>();
        this.fileResourceIds = new Set<string>();
        this.fontSubstitutes = new Set<string>();
        this.registryUsed = 0;
        this.registryAllowance = limits.maxNodes * 32;
        this.payloadUsed = 0;
        this.payloadAllowance = limits.maxNodes * 64;
        this.budgetReported = false;
        this.payloadBudgetReported = false;
    }

    // The diagnostic budget is enforced while the document is walked, not after it: once the
    // allowance is full the fact that a finding was dropped is recorded in `truncated`, so a
    // validity decision is never made from a retained array alone.
    add(code: string, severity: string, message: string, path: string | null): void {
        if (this.found.length >= this.maxDiagnostics) {
            this.truncated = true;
            return;
        }

        this.found.push({ code, severity, message, path: boundedPath(path) });
    }

    spendRegistry(path: string, amount: number): boolean {
        if (this.registryUsed <= this.registryAllowance - amount) {
            this.registryUsed += amount;

            return true;
        }

        this.noteRegistryBudget(path);

        return false;
    }

    spendPayload(path: string, amount: number): boolean {
        if (this.payloadUsed <= this.payloadAllowance - amount) {
            this.payloadUsed += amount;

            return true;
        }

        this.notePayloadBudget(path);

        return false;
    }

    chargePayloadBytes(path: string, text: string): boolean {
        const remaining = this.payloadAllowance - this.payloadUsed;

        if (remaining <= 0) {
            this.spendPayload(path, 1);

            return false;
        }

        const stop = remaining > 2147483647 ? 2147483647 : remaining;

        return this.spendPayload(path, utf8LengthUpTo(text, stop));
    }

    noteRegistryBudget(path: string): void {
        if (this.budgetReported) {
            return;
        }

        this.budgetReported = true;
        this.add(CODE.registryBudgetExceeded, SEVERITY_ERROR, 'The registries and unknown-field data exceeded the validation work budget; the rest of that data was not checked.', path);
    }

    notePayloadBudget(path: string): void {
        if (this.payloadBudgetReported) {
            return;
        }

        this.payloadBudgetReported = true;
        this.add(CODE.payloadBudgetExceeded, SEVERITY_ERROR, 'The extension, unknown and inline data exceeded the validation work budget; the rest of that data was not checked.', path);
    }
}

function levelKey(numberingId: string, level: number): string {
    return numberingId + '\u0000' + level;
}

function ownership(context: ValidationContext, at: string, code: string, field: string, present: boolean, allowed: boolean, key: string | null): void {
    if (!present || allowed) {
        return;
    }

    context.add(code, SEVERITY_ERROR, 'The field ' + field + ' belongs to a different resource kind.', at);
}

// ---------------------------------------------------------------------------
// Extension carriers and unknown properties (sections 12.1, 12.2, 15.4).

function validateUnknown(context: ValidationContext, unknown: UnknownBag, path: string, holder: string): void {
    if (context.payloadBudgetReported || unknown === null) {
        return;
    }

    let index = 0;

    for (const name of unknown.keys()) {
        const at = path + '.unknown[' + index + ']';

        if (!context.spendPayload(at, 4)) {
            return;
        }

        if (name.length === 0) {
            context.add(CODE.unknownFieldInvalid, SEVERITY_ERROR, 'an unknown property must be written with its JSON name; an empty name cannot be round-tripped.', at);
        } else if (isModelledName(holder, name)) {
            context.add(
                CODE.unknownFieldInvalid,
                SEVERITY_ERROR,
                'the name ' + boundedKey(name) + ' is modelled on ' + holder + ', so it cannot also appear in unknown; the document would carry the same field twice.',
                at,
            );
        } else {
            if (!context.chargePayloadBytes(at, name)) {
                return;
            }

            const value = unknown.get(name);

            if (value === undefined || !isWithinRawJsonBounds(value)) {
                context.add(
                    CODE.limitExceeded,
                    SEVERITY_ERROR,
                    'an unknown property is larger than the configured raw-JSON allowance of 4096 nodes within 64 levels.',
                    at,
                );
            }

            if (context.payloadBudgetReported) {
                return;
            }
        }

        index += 1;
    }
}

function validateCarrierName(context: ValidationContext, name: string, at: string): void {
    if (name.length === 0) {
        context.add(CODE.extensionNamespaceInvalid, SEVERITY_ERROR, 'an extension carrier name must be a namespace name; an empty name is not a namespace.', at);

        return;
    }

    if (!isKnownExtensionNamespace(name)) {
        context.add(
            CODE.extensionNamespaceInvalid,
            SEVERITY_WARNING,
            "the extension namespace " + boundedKey(name) + " is not one of the draft's known namespaces; it is preserved as authored.",
            at,
        );
    }
}

function validateExtensionPayload(context: ValidationContext, payload: ExtensionPayload, at: string): void {
    let discriminators = 0;

    if (payload.xml.length !== 0) {
        discriminators += 1;
    }

    if (payload.json !== null) {
        discriminators += 1;
    }

    if (payload.resourceId.length !== 0) {
        discriminators += 1;
    }

    if (discriminators !== 1) {
        context.add(
            CODE.extensionPayloadInvalid,
            SEVERITY_ERROR,
            'an extension payload carries exactly one of xml, json or resourceId; the payload is preserved as authored but its meaning is unknown.',
            at,
        );

        return;
    }

    if (payload.xml.length !== 0) {
        const bytes = utf8LengthUpTo(payload.xml, context.limits.maxInlineExtensionBytes + 1);

        if (!context.spendPayload(at, bytes)) {
            return;
        }

        if (bytes > context.limits.maxInlineExtensionBytes) {
            context.add(
                CODE.extensionSizeExceeded,
                SEVERITY_ERROR,
                'an inline extension payload is larger than the configured limit of ' + context.limits.maxInlineExtensionBytes + ' bytes.',
                at,
            );
        }
    }

    if (payload.json !== null) {
        if (!isWithinRawJsonBounds(payload.json)) {
            context.add(
                CODE.limitExceeded,
                SEVERITY_ERROR,
                'an inline extension payload is larger than the configured raw-JSON allowance of 4096 nodes within 64 levels.',
                at,
            );
        }

        if (context.payloadBudgetReported) {
            return;
        }
    }

    if (payload.resourceId.length !== 0) {
        if (!context.chargePayloadBytes(at, payload.resourceId)) {
            return;
        }

        if (!context.resourceIds.has(payload.resourceId)) {
            context.add(CODE.danglingReference, SEVERITY_ERROR, 'the extension payload references a resource that the document does not declare.', at);
        } else if (!context.fileResourceIds.has(payload.resourceId)) {
            context.add(CODE.resourceKindMismatch, SEVERITY_ERROR, 'an extension payload resourceId must name a file resource.', at);
        }
    }

    if (payload.modelHash.length !== 0) {
        if (!context.chargePayloadBytes(at, payload.modelHash)) {
            return;
        }

        if (!isModelHashWellFormed(payload.modelHash)) {
            context.add(
                CODE.modelHashInvalid,
                SEVERITY_ERROR,
                'a model hash is written algorithm:hex-digest, for example sha256:3b7f; the value is kept as authored.',
                at,
            );
        }
    }

    if (payload.unknown !== null) {
        if (context.payloadBudgetReported) {
            return;
        }

        validateUnknown(context, payload.unknown, at, 'extension');
    }
}

function validateCarriers(context: ValidationContext, x: ExtensionMap, unknown: UnknownBag, path: string, holder: string): void {
    if (x !== null) {
        let index = 0;

        for (const entry of x.entries()) {
            const at = path + '.x[' + index + ']';

            if (!context.spendPayload(at, 4) || !context.chargePayloadBytes(at, entry[0])) {
                return;
            }

            validateCarrierName(context, entry[0], at);
            validateExtensionPayload(context, entry[1], at);

            if (context.payloadBudgetReported) {
                return;
            }

            index += 1;
        }
    }

    if (unknown !== null) {
        validateUnknown(context, unknown, path, holder);
    }
}

// ---------------------------------------------------------------------------
// Marks (section 5.2).

function markPayload(context: ValidationContext, mark: MarkModel, path: string): void {
    validateCarriers(context, mark.x, mark.unknown, path, 'mark');

    const type = mark.type;
    const style = mark.style;
    const href = mark.href;
    const title = mark.title;
    const target = mark.target;
    const hasValue = mark.value !== null;
    const hasStyleId = mark.styleId !== null;

    if (KNOWN_MARK_TYPES.indexOf(type) < 0 && !isExtensionName(type)) {
        context.add(CODE.markUnknown, SEVERITY_WARNING, 'The mark is not in the draft; it is kept so the run survives.', path);
    }

    if (PAYLOAD_VALIDATED_MARK_TYPES.indexOf(type) < 0) {
        if (style.length > 0 || mark.double || href.length > 0 || title.length > 0 || target.length > 0 || hasValue || hasStyleId) {
            context.add(CODE.markPayloadInvalid, SEVERITY_ERROR, 'A mark the draft writes as a bare name carries no payload.', path);
        }

        return;
    }

    if (BARE_MARK_TYPES.indexOf(type) >= 0) {
        if (style.length > 0 || mark.double || href.length > 0 || title.length > 0 || target.length > 0 || hasValue || hasStyleId) {
            context.add(CODE.markPayloadInvalid, SEVERITY_ERROR, 'This mark takes no payload.', path);
        }

        return;
    }

    if (type === 'underline') {
        if (style.length > 0 && ['single', 'double', 'dotted', 'dashed', 'wavy', 'thick'].indexOf(style) < 0) {
            context.add(CODE.markPayloadInvalid, SEVERITY_ERROR, 'An underline style must be single, double, dotted, dashed, wavy or thick.', path);
        }

        if (mark.double || href.length > 0 || title.length > 0 || target.length > 0 || hasStyleId) {
            context.add(CODE.markPayloadInvalid, SEVERITY_ERROR, 'An underline carries only a style and a colour.', path);
        }

        return;
    }

    if (type === 'strike') {
        if (style.length > 0 || href.length > 0 || title.length > 0 || target.length > 0 || hasStyleId) {
            context.add(CODE.markPayloadInvalid, SEVERITY_ERROR, 'A strike carries only its double flag and a colour.', path);
        }

        return;
    }

    if (type === 'link') {
        if (href.length === 0) {
            context.add(CODE.markPayloadInvalid, SEVERITY_ERROR, 'A link mark must name its target.', path);
        }

        if (style.length > 0 || mark.double || hasValue || hasStyleId) {
            context.add(CODE.markPayloadInvalid, SEVERITY_ERROR, 'A link mark carries only href, title and target.', path);
        }

        if (href.length > 0 && !isAllowedHref(href)) {
            context.add(CODE.linkSchemeInvalid, SEVERITY_ERROR, 'A link may only use https, http, mailto or tel, or be a relative reference.', path);
        }

        return;
    }

    if (type === 'color' || type === 'highlight') {
        if (!hasValue) {
            context.add(CODE.markPayloadInvalid, SEVERITY_ERROR, 'This mark requires a colour payload.', path);
        } else if (!isColorWellFormed(mark.value)) {
            context.add(CODE.colorInvalid, SEVERITY_ERROR, 'A colour must be a hex value, a theme colour with a tint, or auto.', path);
        }

        if (style.length > 0 || mark.double || href.length > 0 || title.length > 0 || target.length > 0 || hasStyleId) {
            context.add(CODE.markPayloadInvalid, SEVERITY_ERROR, 'This mark carries only a colour.', path);
        }

        return;
    }

    // type === 'style'
    if (!hasStyleId) {
        context.add(CODE.markPayloadInvalid, SEVERITY_ERROR, 'A style mark must name a character style.', path);
    } else if (!context.styleIds.has(mark.styleId === null ? '' : mark.styleId as string)) {
        context.add(CODE.danglingReference, SEVERITY_ERROR, 'The style mark references a style that does not exist.', path);
    } else if (!context.characterStyleIds.has(mark.styleId === null ? '' : mark.styleId as string)) {
        context.add(CODE.styleKindMismatch, SEVERITY_ERROR, 'The style mark references a style of the wrong kind; a run may only use a character style.', path);
    }

    if (style.length > 0 || mark.double || href.length > 0 || title.length > 0 || target.length > 0 || hasValue) {
        context.add(CODE.markPayloadInvalid, SEVERITY_ERROR, 'A style mark carries only a styleId.', path);
    }
}

function validateMarkSet(context: ValidationContext, marks: MarkModel[], path: string): void {
    const seen = new Set<string>();

    for (let index = 0; index < marks.length; index += 1) {
        const mark = marks[index];
        const markPath = path + '.marks[' + index + ']';
        const type = mark.type;

        if (seen.has(type)) {
            context.add(CODE.markDuplicate, SEVERITY_ERROR, 'A mark type may appear only once in a run.', markPath);
        } else {
            seen.add(type);
        }

        if (type === 'opaque') {
            context.add(CODE.markPayloadInvalid, SEVERITY_ERROR, 'opaque is an inline node kind, not a mark.', markPath);
        }

        if (KNOWN_MARK_TYPES.indexOf(type) < 0 && !isExtensionName(type)) {
            context.add(CODE.markUnknown, SEVERITY_WARNING, 'The mark is not in the draft; it is kept so the run survives.', markPath);
        }

        if (isExtensionName(type) && !isWellFormedExtensionName(type)) {
            context.add(CODE.extensionNameInvalid, SEVERITY_WARNING, 'An extension mark must be written ext:<vendor>.<name>.', markPath);
        }

        if (seen.has('subscript') && seen.has('superscript')) {
            context.add(CODE.markConflict, SEVERITY_ERROR, 'subscript and superscript cannot both apply to one run.', path);
        }

        if (seen.has('color') && seen.has('highlight')) {
            context.add(CODE.markConflict, SEVERITY_WARNING, 'color and highlight both set a colour; the renderer decides which wins.', path);
        }

        markPayload(context, mark, markPath);
    }
}

// ---------------------------------------------------------------------------
// Paragraph format (section 7.1).

function lengthFinding(context: ValidationContext, path: string, field: string, length: LengthValue | null): void {
    if (length === null || Number.isFinite(length.value)) {
        return;
    }

    context.add(CODE.lengthInvalid, SEVERITY_ERROR, 'The length ' + field + ' must be a finite number of points or a percentage.', path);
}

function formatFindings(context: ValidationContext, path: string, format: ParagraphFormatModel): void {
    if (format.align.length > 0 && KNOWN_ALIGNMENTS.indexOf(format.align) < 0) {
        context.add(CODE.formatInvalid, SEVERITY_ERROR, 'An unknown text alignment cannot be applied.', path);
    }

    if (format.outlineLevel !== 0 && (format.outlineLevel < 0 || format.outlineLevel > 9)) {
        context.add(CODE.formatInvalid, SEVERITY_ERROR, 'An outline level must be 0 (body text) or 1-9.', path);
    }

    if (format.direction.length > 0 && KNOWN_DIRECTIONS.indexOf(format.direction) < 0) {
        context.add(CODE.formatInvalid, SEVERITY_ERROR, 'An unknown text direction cannot be applied.', path);
    }

    const indent = format.indent;

    if (indent !== null) {
        lengthFinding(context, path, 'indent.left', indent.left);
        lengthFinding(context, path, 'indent.right', indent.right);
        lengthFinding(context, path, 'indent.firstLine', indent.firstLine);
        lengthFinding(context, path, 'indent.hanging', indent.hanging);

        if (indent.firstLine !== null && indent.hanging !== null) {
            context.add(CODE.formatConflict, SEVERITY_ERROR, 'firstLine and hanging indents are mutually exclusive.', path);
        }
    }

    const spacing = format.spacing;

    if (spacing === null) {
        return;
    }

    lengthFinding(context, path, 'spacing.before', spacing.before);
    lengthFinding(context, path, 'spacing.after', spacing.after);

    if (spacing.line !== null && (!Number.isFinite(spacing.line) || spacing.line <= 0)) {
        context.add(CODE.formatInvalid, SEVERITY_ERROR, 'A line spacing value must be a finite number greater than zero.', path);
    }

    if (spacing.lineRule.length > 0 && KNOWN_LINE_RULES.indexOf(spacing.lineRule) < 0) {
        context.add(CODE.formatInvalid, SEVERITY_ERROR, 'An unknown line rule cannot be applied.', path);
    }
}

// ---------------------------------------------------------------------------
// Table format (section 7.3).

function tableLengthFinding(context: ValidationContext, path: string, field: string, length: LengthValue | null, positive: boolean): void {
    if (length === null) {
        return;
    }

    if (!Number.isFinite(length.value) || length.unit !== 'pt') {
        context.add(CODE.lengthInvalid, SEVERITY_ERROR, 'The ' + field + ' must be a finite number of points; a percentage is not a table measurement.', path);

        return;
    }

    if (length.value < 0 || (positive && length.value === 0)) {
        context.add(CODE.lengthInvalid, SEVERITY_ERROR, 'The ' + field + ' must be greater than zero.', path);
    }
}

function paddingFindings(context: ValidationContext, path: string, padding: TablePaddingModel, field: string): void {
    tableLengthFinding(context, path, field, padding.all, false);
    tableLengthFinding(context, path, field + '.top', padding.top, false);
    tableLengthFinding(context, path, field + '.right', padding.right, false);
    tableLengthFinding(context, path, field + '.bottom', padding.bottom, false);
    tableLengthFinding(context, path, field + '.left', padding.left, false);

    if (padding.all !== null && (padding.top !== null || padding.right !== null || padding.bottom !== null || padding.left !== null)) {
        context.add(CODE.tablePaddingConflict, SEVERITY_ERROR, 'A uniform padding value and a per-edge padding value cannot both be authored.', path);
    }
}

function borderFinding(context: ValidationContext, path: string, field: string, border: TableBorderModel | null): void {
    if (border === null) {
        return;
    }

    if (border.style.length === 0 || !isIdentifier(border.style)) {
        context.add(
            CODE.tableBorderInvalid,
            SEVERITY_ERROR,
            'A border must name a style such as single or none; the draft does not enumerate the vocabulary, so the name is kept as authored.',
            path,
        );
    }

    tableLengthFinding(context, path, field + ' width', border.width, false);

    if (border.color !== null && !isColorWellFormed(border.color)) {
        context.add(CODE.colorInvalid, SEVERITY_ERROR, 'A border colour must be a well-formed colour value.', path);
    }
}

function tableFormatFindings(context: ValidationContext, path: string, format: TableFormatModel): void {
    if (format.tableLayout.length > 0 && KNOWN_TABLE_LAYOUT_MODES.indexOf(format.tableLayout) < 0) {
        context.add(CODE.tableLayoutModeInvalid, SEVERITY_ERROR, 'format.tableLayout must be fixed or auto.', path);
    }

    if (format.direction.length > 0 && KNOWN_DIRECTIONS.indexOf(format.direction) < 0) {
        context.add(CODE.tableDirectionInvalid, SEVERITY_ERROR, 'A table direction must be ltr or rtl.', path);
    }

    tableLengthFinding(context, path, 'format.cellSpacing', format.cellSpacing, false);

    if (format.cellPadding !== null) {
        paddingFindings(context, path, format.cellPadding, 'format.cellPadding');
    }

    const borders = format.borders;

    if (borders === null) {
        return;
    }

    borderFinding(context, path, 'border top', borders.top);
    borderFinding(context, path, 'border right', borders.right);
    borderFinding(context, path, 'border bottom', borders.bottom);
    borderFinding(context, path, 'border left', borders.left);
    borderFinding(context, path, 'border insideH', borders.insideH);
    borderFinding(context, path, 'border insideV', borders.insideV);
    borderFinding(context, path, 'border all', borders.all);
}

function cellBorderFindings(context: ValidationContext, path: string, borders: TableBordersModel): void {
    borderFinding(context, path, 'cell border top', borders.top);
    borderFinding(context, path, 'cell border right', borders.right);
    borderFinding(context, path, 'cell border bottom', borders.bottom);
    borderFinding(context, path, 'cell border left', borders.left);
    borderFinding(context, path, 'cell border insideH', borders.insideH);
    borderFinding(context, path, 'cell border insideV', borders.insideV);
    borderFinding(context, path, 'cell border all', borders.all);
}

// ---------------------------------------------------------------------------
// List format (section 7.4).

function listFormatFindings(context: ValidationContext, path: string, format: ListFormatModel | null): void {
    if (format === null) {
        return;
    }

    const numberFormat = format.numberFormat;

    if (numberFormat.length === 0 || !isIdentifier(numberFormat)) {
        context.add(
            CODE.listFormatInvalid,
            SEVERITY_ERROR,
            'a list number format must be a name such as decimal, lowerLetter or bullet.',
            path + ' format',
        );

        return;
    }

    if (KNOWN_NUMBER_FORMATS.indexOf(numberFormat) < 0) {
        context.add(
            CODE.numberFormatUnknown,
            SEVERITY_WARNING,
            'the number format is kept as authored; M1 renders decimal, lowerLetter, upperLetter, lowerRoman, upperRoman, bullet and none.',
            path + ' format',
        );
    }
}

// ---------------------------------------------------------------------------
// Image placement (section 10.2).

function imagePlacementSizeFinding(context: ValidationContext, at: string, field: string, length: LengthValue | null): void {
    if (length === null) {
        return;
    }

    if (!Number.isFinite(length.value)) {
        context.add(CODE.lengthInvalid, SEVERITY_ERROR, 'the length ' + field + ' must be a finite number of points or a percentage.', at);

        return;
    }

    if (length.unit === 'percent') {
        if (length.value < 0 || length.value > 100) {
            context.add(CODE.lengthInvalid, SEVERITY_ERROR, 'the length ' + field + ' must be a percentage between 0 and 100.', at);
        }

        return;
    }

    if (length.unit !== 'pt') {
        context.add(CODE.lengthInvalid, SEVERITY_ERROR, 'the length ' + field + ' must be written in points or as a percentage.', at);

        return;
    }

    if (length.value <= 0) {
        context.add(CODE.lengthInvalid, SEVERITY_ERROR, 'the length ' + field + ' must be a positive number of points.', at);
    }
}

function imageCropFinding(context: ValidationContext, at: string, field: string, edge: LengthValue | null): void {
    if (edge === null) {
        return;
    }

    if (!Number.isFinite(edge.value) || edge.unit !== 'percent') {
        context.add(CODE.imagePlacementInvalid, SEVERITY_ERROR, 'a crop edge is a percentage of the source image.', at);

        return;
    }

    if (edge.value < 0 || edge.value > 100) {
        context.add(CODE.lengthInvalid, SEVERITY_ERROR, 'the length ' + field + ' must be a percentage between 0 and 100.', at);
    }
}

function imageBorderFinding(context: ValidationContext, at: string, border: TableBorderModel | null): void {
    if (border === null) {
        return;
    }

    if (border.style.length === 0 || !isIdentifier(border.style)) {
        context.add(
            CODE.imagePlacementInvalid,
            SEVERITY_ERROR,
            'an image border must name a style such as single or none; the draft does not enumerate the vocabulary, so the name is kept as authored.',
            at + ' border',
        );
    }

    if (border.width !== null) {
        const width = border.width;

        if (!Number.isFinite(width.value) || width.unit !== 'pt') {
            context.add(
                CODE.lengthInvalid,
                SEVERITY_ERROR,
                'the length border.width must be a finite number of points; a percentage is not an image measurement.',
                at + ' border',
            );
        } else if (width.value <= 0) {
            context.add(CODE.lengthInvalid, SEVERITY_ERROR, 'the length border.width must be greater than zero.', at + ' border');
        }
    }

    if (border.color !== null && !isColorWellFormed(border.color)) {
        context.add(CODE.colorInvalid, SEVERITY_ERROR, 'a border colour must be a well-formed colour value.', at + ' border');
    }
}

function validateImagePlacement(context: ValidationContext, placement: ImagePlacementModel | null, at: string): void {
    if (placement === null) {
        context.add(CODE.imagePlacementInvalid, SEVERITY_ERROR, 'an image node must carry an image payload describing what it shows.', at);

        return;
    }

    const resourceId = placement.resourceId;

    if (resourceId.length === 0) {
        context.add(CODE.imagePlacementInvalid, SEVERITY_ERROR, 'an image must name the resource it displays.', at);
    } else if (!context.resourceIds.has(resourceId)) {
        context.add(CODE.danglingReference, SEVERITY_ERROR, 'the image references a resource the document does not declare.', at);
    } else if (!context.imageResourceIds.has(resourceId)) {
        context.add(CODE.resourceKindMismatch, SEVERITY_ERROR, 'an image reference must name an image resource, not a font or a file.', at);
    }

    if (placement.alt.length === 0 && !placement.decorative) {
        context.add(CODE.imageAltMissing, SEVERITY_WARNING, 'a non-decorative image has no alt text, so a reader cannot describe it.', at);
    }

    const size = placement.size;

    if (size !== null) {
        imagePlacementSizeFinding(context, at, 'size.width', size.width);
        imagePlacementSizeFinding(context, at, 'size.height', size.height);
    }

    if (placement.crop !== null) {
        imageCropFinding(context, at, 'crop.left', placement.crop.left);
        imageCropFinding(context, at, 'crop.top', placement.crop.top);
        imageCropFinding(context, at, 'crop.right', placement.crop.right);
        imageCropFinding(context, at, 'crop.bottom', placement.crop.bottom);
    }

    if (!Number.isFinite(placement.rotation)) {
        context.add(CODE.imagePlacementInvalid, SEVERITY_ERROR, 'an image rotation must be a finite number of degrees.', at + ' rotation');
    }

    if (placement.flip.length > 0 && ['horizontal', 'vertical', 'both'].indexOf(placement.flip) < 0) {
        context.add(CODE.imagePlacementInvalid, SEVERITY_ERROR, 'an image flip must be horizontal, vertical or both.', at + ' flip');
    }

    if (placement.wrap.length > 0 && ['inline', 'square', 'tight', 'through', 'topBottom', 'none'].indexOf(placement.wrap) < 0) {
        context.add(CODE.imagePlacementInvalid, SEVERITY_ERROR, 'an image wrap must be inline, square, tight, through, topBottom or none.', at + ' wrap');
    }

    const floating = ['square', 'tight', 'through', 'topBottom'].indexOf(placement.wrap) >= 0;

    if (placement.anchor !== null) {
        if (!floating) {
            context.add(CODE.imagePlacementInvalid, SEVERITY_ERROR, 'an anchor only applies to a floating image.', at + ' anchor');
        } else if (['paragraph', 'page', 'character', 'margin'].indexOf(placement.anchor.to) < 0) {
            context.add(CODE.imagePlacementInvalid, SEVERITY_ERROR, 'an image anchor must name paragraph, page, character or margin.', at + ' anchor to');
        }

        imagePlacementSizeFinding(context, at, 'anchor.x', placement.anchor.x);
        imagePlacementSizeFinding(context, at, 'anchor.y', placement.anchor.y);
    }

    if (placement.behindText && !floating) {
        context.add(CODE.imagePlacementInvalid, SEVERITY_ERROR, 'an image can only sit behind text when it floats.', at + ' behindText');
    }

    if (floating) {
        context.add(CODE.capabilityDeferred, SEVERITY_WARNING, 'a floating image is preserved; M1 does not compute its geometry or place it.', at);
    }

    imageBorderFinding(context, at, placement.border);

    if (placement.href.length > 0 && !isAllowedHref(placement.href)) {
        context.add(CODE.linkSchemeInvalid, SEVERITY_ERROR, 'an image link must use a scheme the approved draft allows.', at + ' link href');
    }

    validateCarriers(context, null, placement.unknown, at, 'placement');
}

// ---------------------------------------------------------------------------
// Registries.

function validateNumberingRegistry(context: ValidationContext, registry: Map<string, NumberingDefinitionModel> | null): void {
    if (registry === null) {
        return;
    }

    for (const entry of registry.entries()) {
        const at = 'numbering.' + boundedKey(entry[0]);

        if (!context.spendRegistry(at, 8)) {
            return;
        }

        if (entry[0].length === 0 || entry[0].length > KEY_MAX) {
            context.add(
                CODE.idMalformed,
                SEVERITY_ERROR,
                'a numbering key must be a document-wide identifier: 1-64 characters of letters, digits, \u0027_\u0027, \u0027-\u0027, \u0027.\u0027 or \u0027:\u0027.',
                boundedPath(at),
            );

            continue;
        }

        context.numberingIds.add(entry[0]);

        for (const level of entry[1].levels) {
            if (!context.spendRegistry(at + ' levels', 2)) {
                return;
            }

            context.numberingLevels.add(levelKey(entry[0], level.level));
        }
    }

    for (const entry of registry.entries()) {
        if (entry[0].length === 0 || entry[0].length > KEY_MAX) {
            continue;
        }

        const at = 'numbering.' + entry[0];
        const definition = entry[1];

        if (!context.spendRegistry(at, 24 + 2 * definition.levels.length)) {
            return;
        }

        validateNumberingDefinition(context, entry[0], definition, at);
    }
}

function validateNumberingDefinition(context: ValidationContext, key: string, definition: NumberingDefinitionModel, at: string): void {
    if (key.length === 0 || !isNodeId(key)) {
        context.add(
            CODE.idMalformed,
            SEVERITY_ERROR,
            'a numbering key must be a document-wide identifier: 1-64 characters of letters, digits, \u0027_\u0027, \u0027-\u0027, \u0027.\u0027 or \u0027:\u0027.',
            boundedPath(at),
        );
    }

    const declared = new Set<number>();

    for (const level of definition.levels) {
        if (level.level >= 0 && level.level <= 8) {
            declared.add(level.level);
        }
    }

    const seen = new Set<number>();

    for (let index = 0; index < definition.levels.length; index += 1) {
        const level = definition.levels[index];
        const atLevel = at + ' level[' + index + ']';

        if (level.level < 0 || level.level > 8) {
            context.add(CODE.numberingLevelInvalid, SEVERITY_ERROR, 'a numbering level must be between 0 and 8.', atLevel + ' level');
        } else if (seen.has(level.level)) {
            context.add(CODE.duplicateId, SEVERITY_ERROR, 'the level ' + level.level + ' is declared twice in this numbering definition.', atLevel + ' level');
        }

        seen.add(level.level);

        if (level.suffix.length > 0 && KNOWN_NUMBERING_SUFFIXES.indexOf(level.suffix) < 0) {
            context.add(CODE.numberingSuffixInvalid, SEVERITY_ERROR, 'a numbering suffix must be tab, space or none.', atLevel + ' suffix');
        }

        if (level.start !== null && level.start < 0) {
            context.add(CODE.numberingStartInvalid, SEVERITY_ERROR, 'a numbering start must be zero or a positive number when authored.', atLevel + ' start');
        }

        if (level.restartAfter !== null) {
            const restart = level.restartAfter;

            if (restart < 0 || restart > 8 || restart === level.level || !declared.has(restart)) {
                context.add(CODE.numberingRestartInvalid, SEVERITY_ERROR, 'restartAfter must name another level this definition declares.', atLevel + ' restartAfter');
            }
        }

        if (level.indent !== null) {
            lengthFinding(context, atLevel, 'indent.left', level.indent.left);
            lengthFinding(context, atLevel, 'indent.right', level.indent.right);
            lengthFinding(context, atLevel, 'indent.firstLine', level.indent.firstLine);
            lengthFinding(context, atLevel, 'indent.hanging', level.indent.hanging);

            if (level.indent.firstLine !== null && level.indent.hanging !== null) {
                context.add(CODE.formatConflict, SEVERITY_ERROR, 'firstLine and hanging indents are mutually exclusive.', atLevel);
            }
        }

        if (!context.spendRegistry(atLevel, 2 * level.marks.length)) {
            return;
        }

        validateMarkSet(context, level.marks, atLevel);
        validateCarriers(context, level.x, level.unknown, atLevel, 'numberingLevel');
    }

    validateCarriers(context, definition.x, definition.unknown, at, 'numbering');
}

function validateNumberingInstances(context: ValidationContext, registry: Map<string, NumberingInstanceModel> | null): void {
    if (registry === null) {
        return;
    }

    for (const entry of registry.entries()) {
        const at = 'numberingInstances.' + boundedKey(entry[0]);

        if (!context.spendRegistry(at, 8)) {
            return;
        }

        if (entry[0].length === 0 || entry[0].length > KEY_MAX) {
            context.add(
                CODE.idMalformed,
                SEVERITY_ERROR,
                'a numbering instance key must be a document-wide identifier: 1-64 characters of letters, digits, \u0027_\u0027, \u0027-\u0027, \u0027.\u0027 or \u0027:\u0027.',
                boundedPath(at),
            );

            continue;
        }

        context.numberingInstanceIds.add(entry[0]);
        context.numberingInstanceDefinitions.set(entry[0], entry[1].numberingId);
    }

    for (const entry of registry.entries()) {
        if (entry[0].length === 0 || entry[0].length > KEY_MAX) {
            continue;
        }

        const at = 'numberingInstances.' + boundedKey(entry[0]);

        if (!context.spendRegistry(at, 24)) {
            return;
        }

        if (entry[0].length === 0 || !isNodeId(entry[0])) {
            context.add(
                CODE.idMalformed,
                SEVERITY_ERROR,
                'a numbering instance key must be a document-wide identifier: 1-64 characters of letters, digits, \u0027_\u0027, \u0027-\u0027, \u0027.\u0027 or \u0027:\u0027.',
                boundedPath(at),
            );
        }

        const inherited = entry[1].numberingId;

        if (inherited !== null && !context.numberingIds.has(inherited)) {
            context.add(
                CODE.danglingReference,
                SEVERITY_ERROR,
                'the instance ' + boundedKey(entry[0]) + ' names a numbering definition the document does not declare.',
                at + ' numberingId',
            );
        }

        validateCarriers(context, entry[1].x, entry[1].unknown, at, 'numberingInstance');
    }
}

function validateResourceRegistry(context: ValidationContext, registry: Map<string, ResourceDescriptorModel> | null): void {
    if (registry === null) {
        return;
    }

    for (const entry of registry.entries()) {
        const at = 'resources.' + boundedKey(entry[0]);

        if (!context.spendRegistry(at, 8)) {
            return;
        }

        if (entry[0].length === 0 || entry[0].length > KEY_MAX) {
            context.add(
                CODE.idMalformed,
                SEVERITY_ERROR,
                'a resource key must be a document-wide identifier: 1-64 characters of letters, digits, \u0027_\u0027, \u0027-\u0027, \u0027.\u0027 or \u0027:\u0027.',
                boundedPath(at),
            );

            continue;
        }

        context.resourceIds.add(entry[0]);

        const kind = entry[1].kind;

        if (kind === 'image') {
            context.imageResourceIds.add(entry[0]);
        } else if (kind === 'font') {
            context.fontResourceIds.add(entry[0]);
        } else if (kind === 'file') {
            context.fileResourceIds.add(entry[0]);
        }
    }

    for (const entry of registry.entries()) {
        if (entry[0].length === 0 || entry[0].length > KEY_MAX) {
            continue;
        }

        const at = 'resources.' + entry[0];

        if (!context.spendRegistry(at, 24)) {
            return;
        }

        validateResourceDescriptor(context, entry[0], entry[1], at);
    }

    detectSubstituteCycles(context, registry);
}

function validateResourceDescriptor(context: ValidationContext, key: string, descriptor: ResourceDescriptorModel, at: string): void {
    if (key.length === 0 || !isNodeId(key)) {
        context.add(
            CODE.idMalformed,
            SEVERITY_ERROR,
            'a resource key must be a document-wide identifier: 1-64 characters of letters, digits, \u0027_\u0027, \u0027-\u0027, \u0027.\u0027 or \u0027:\u0027.',
            boundedPath(at),
        );
    }

    const kind = descriptor.kind;
    const image = kind === 'image';
    const font = kind === 'font';
    const file = kind === 'file';

    if (!image && !font && !file) {
        context.add(CODE.resourceKindInvalid, SEVERITY_ERROR, 'a resource kind must be image, font or file.', at + ' kind');
    }

    ownership(context, at, CODE.resourcePayloadInvalid, 'image', descriptor.image !== null, image, key);
    ownership(context, at, CODE.resourcePayloadInvalid, 'font', descriptor.font !== null, font, key);
    ownership(context, at, CODE.resourcePayloadInvalid, 'file', descriptor.file !== null, file, key);

    if (descriptor.image !== null) {
        validateImageDescriptor(context, key, descriptor.image, at + ' image');
    }

    if (descriptor.font !== null) {
        validateFontDescriptor(context, key, descriptor.font, at + ' font');
    }

    if (descriptor.file !== null) {
        validateFileDescriptor(context, key, descriptor.file, at + ' file');
    }

    if (descriptor.source !== null) {
        const declaredBytes = descriptor.image === null ? null : descriptor.image.bytes;

        validateResourceSource(context, key, descriptor.source, at + ' source', declaredBytes);
    }

    validateCarriers(context, descriptor.x, descriptor.unknown, at, 'resource');
}

function validateImageDescriptor(context: ValidationContext, key: string, image: ImageResourceModel, at: string): void {
    if (image.mediaType.length === 0) {
        context.add(CODE.resourceMetadataMissing, SEVERITY_WARNING, 'an image resource names no media type, so a reader cannot say how it would decode it.', at + ' mediaType');
    }

    if (image.width !== null && (!Number.isFinite(image.width) || image.width <= 0)) {
        context.add(CODE.resourceMetadataInvalid, SEVERITY_ERROR, 'an intrinsic image width must be a positive number of pixels.', at + ' width');
    }

    if (image.height !== null && (!Number.isFinite(image.height) || image.height <= 0)) {
        context.add(CODE.resourceMetadataInvalid, SEVERITY_ERROR, 'an intrinsic image height must be a positive number of pixels.', at + ' height');
    }

    if (image.dpi !== null && image.dpi <= 0) {
        context.add(CODE.resourceMetadataInvalid, SEVERITY_ERROR, 'a resolution must be a positive number of dots per inch.', at + ' dpi');
    }

    if (image.bytes !== null) {
        const declared = Number.parseInt(image.bytes, 10);

        if (!Number.isFinite(declared) || declared < 0) {
            context.add(CODE.resourceMetadataInvalid, SEVERITY_ERROR, 'a declared byte count cannot be negative.', at + ' bytes');
        }
    }

    if (image.sha256.length > 0 && !isSha256Hex(image.sha256)) {
        context.add(CODE.resourceDigestInvalid, SEVERITY_ERROR, 'a sha256 value must be 64 hexadecimal digits; the digest itself is not recomputed in M1.', at + ' sha256');
    }

    validateCarriers(context, null, image.unknown, at, 'resource');
}

function validateFontDescriptor(context: ValidationContext, key: string, font: FontResourceModel, at: string): void {
    if (font.family.length === 0) {
        context.add(CODE.resourceMetadataMissing, SEVERITY_WARNING, 'a font resource names no family, so a reader cannot say what it would render.', at + ' family');
    }

    if (font.format.length > 0 && KNOWN_FONT_FORMATS.indexOf(font.format) < 0) {
        context.add(
            CODE.resourceMetadataInvalid,
            SEVERITY_WARNING,
            'the font format ' + boundedKey(font.format) + ' is not one the approved draft names; it is preserved as authored.',
            at + ' format',
        );
    }

    if (font.subset && !font.embedded) {
        context.add(CODE.resourceMetadataInvalid, SEVERITY_WARNING, 'a subset flag only means anything for an embedded font.', at + ' subset');
    }

    if (font.substitute.length === 0) {
        return;
    }

    context.fontSubstitutes.add(key);

    if (!context.resourceIds.has(font.substitute)) {
        context.add(CODE.danglingReference, SEVERITY_ERROR, 'the substitute font ' + boundedKey(font.substitute) + ' is not declared.', at + ' substitute');
    } else if (!context.fontResourceIds.has(font.substitute)) {
        context.add(CODE.resourceKindMismatch, SEVERITY_ERROR, 'a font substitute must name another font resource.', at + ' substitute');
    }
}

function validateFileDescriptor(context: ValidationContext, key: string, file: FileResourceModel, at: string): void {
    if (file.name.length === 0) {
        context.add(CODE.resourceMetadataMissing, SEVERITY_WARNING, 'a file resource names no file, so the part it stands for cannot be identified.', at + ' name');
    }

    validateCarriers(context, null, file.unknown, at, 'resource');
}

function validateResourceSource(context: ValidationContext, key: string, source: ResourceSourceModel, at: string, declaredBytes: string | null): void {
    const kind = source.kind;

    if (KNOWN_SOURCE_KINDS.indexOf(kind) < 0) {
        context.add(CODE.resourceSourceInvalid, SEVERITY_ERROR, 'a resource source kind must be inline, url, storage or package.', at + ' kind');

        return;
    }

    const inline = kind === 'inline';
    const url = kind === 'url';
    const storage = kind === 'storage';
    const packageKind = kind === 'package';

    ownership(context, at, CODE.resourcePayloadInvalid, 'data', source.data.length !== 0, inline, key);
    ownership(context, at, CODE.resourcePayloadInvalid, 'href', source.href.length !== 0, url, key);
    ownership(context, at, CODE.resourcePayloadInvalid, 'storageId', source.storageId.length !== 0, storage, key);
    ownership(context, at, CODE.resourcePayloadInvalid, 'path', source.path.length !== 0, packageKind, key);

    if (inline) {
        if (source.data.length === 0) {
            context.add(CODE.resourceSourceInvalid, SEVERITY_ERROR, 'an inline source must carry base64 data.', at);
        } else {
            validateInlineBytes(context, key, source.data, at, declaredBytes);
        }
    }

    if (url) {
        if (source.href.length === 0) {
            context.add(CODE.resourceSourceInvalid, SEVERITY_ERROR, 'a url source must name an address.', at);
        } else if (!isAbsoluteHttpAddress(source.href)) {
            context.add(
                CODE.resourceUrlInvalid,
                SEVERITY_ERROR,
                'a resource address must be an absolute http(s) URL with a host; relative paths, file, data and other schemes are never fetched.',
                at + ' href',
            );
        }
    }

    if (storage && source.storageId.length === 0) {
        context.add(CODE.resourceSourceInvalid, SEVERITY_ERROR, 'a storage source must name a storageId.', at);
    }

    if (packageKind) {
        context.add(
            CODE.resourceSourceInvalid,
            SEVERITY_ERROR,
            'a package source names a path inside the file an import is reading; it is an import representation, not a canonical saved document.',
            at,
        );
    }

    validateCarriers(context, null, source.unknown, at, 'source');
}

function validateInlineBytes(context: ValidationContext, key: string, data: string, at: string, declaredBytes: string | null): void {
    const limit = context.limits.maxResourceInlineBytes;
    const encodedAllowance = Math.floor((limit + 2) / 3) * 4;

    if (data.length > encodedAllowance) {
        context.add(
            CODE.resourceSizeExceeded,
            SEVERITY_ERROR,
            'inline resource data is larger than the configured inline resource limit of ' + limit + ' decoded bytes.',
            at + ' data',
        );

        return;
    }

    if (!context.spendPayload(at, data.length)) {
        return;
    }

    let padding = 0;

    for (let index = data.length - 1; index >= 0 && padding < 2; index -= 1) {
        if (data[index] !== '=') {
            break;
        }

        padding += 1;
    }

    const body = data.length - padding;

    if (data.length % 4 !== 0
        || (padding === 0 && body % 4 !== 0)
        || (padding === 1 && body % 4 !== 3)
        || (padding === 2 && body % 4 !== 2)) {
        context.add(CODE.resourceDataInvalid, SEVERITY_ERROR, 'inline resource data must be well-formed base64 with correct padding.', at + ' data');

        return;
    }

    for (let index = 0; index < body; index += 1) {
        const character = data[index];

        if (!((character >= 'A' && character <= 'Z') || (character >= 'a' && character <= 'z') || (character >= '0' && character <= '9') || character === '+' || character === '/')) {
            context.add(CODE.resourceDataInvalid, SEVERITY_ERROR, 'inline resource data must be well-formed base64 with correct padding.', at + ' data');

            return;
        }
    }

    const remainder = body % 4;
    const decoded = Math.floor(body / 4) * 3 + (remainder === 3 ? 2 : remainder === 2 ? 1 : 0);

    if (!context.spendPayload(at, decoded)) {
        return;
    }

    if (decoded > limit) {
        context.add(
            CODE.resourceSizeExceeded,
            SEVERITY_ERROR,
            'inline resource data is larger than the configured inline resource limit of ' + limit + ' decoded bytes.',
            at + ' data',
        );
    }

    if (declaredBytes !== null) {
        const declared = Number.parseInt(declaredBytes, 10);

        if (Number.isFinite(declared) && decoded !== declared) {
            context.add(
                CODE.resourceBytesMismatch,
                SEVERITY_ERROR,
                'the declared byte count ' + declared + ' does not match the ' + decoded + ' bytes the inline data carries.',
                at,
            );
        }
    }
}

function detectSubstituteCycles(context: ValidationContext, items: Map<string, ResourceDescriptorModel>): void {
    const state = new Map<string, number>();
    const stack: string[] = [];

    for (const start of items.keys()) {
        if (state.has(start)) {
            continue;
        }

        state.set(start, 1);
        stack.push(start);

        while (stack.length > 0) {
            const key = stack[stack.length - 1];
            const descriptor = items.get(key);
            const substitute = descriptor === undefined || descriptor === null || descriptor.font === null ? '' : descriptor.font.substitute;
            let finished = true;

            if (!context.spendRegistry('resources.' + boundedKey(key), 2)) {
                return;
            }

            if (substitute.length > 0 && items.has(substitute)) {
                const nextState = state.has(substitute) ? state.get(substitute) as number : 0;

                if (nextState === 1) {
                    context.add(
                        CODE.cycleDetected,
                        SEVERITY_ERROR,
                        'the font substitute chain through ' + boundedKey(substitute) + ' returns to a resource already on the chain; substitution is not followed further.',
                        'resources.' + boundedKey(key) + ' substitute',
                    );

                    state.set(key, 2);
                    stack.pop();

                    continue;
                }

                if (nextState === 0) {
                    state.set(substitute, 1);
                    stack.push(substitute);
                    finished = false;
                }
            }

            if (finished) {
                state.set(key, 2);
                stack.pop();
            }
        }

        stack.length = 0;
    }
}

function validateStyleCatalog(context: ValidationContext, catalog: StylesCatalogModel | null): void {
    if (catalog === null) {
        return;
    }

    if (catalog.defaults !== null) {
        const defaults = catalog.defaults;

        if (!context.spendRegistry('styles defaults', 8 + 2 * defaults.marks.length)) {
            return;
        }

        if (defaults.format !== null) {
            formatFindings(context, 'styles defaults format', defaults.format);
        }

        validateMarkSet(context, defaults.marks, 'styles defaults');
        validateCarriers(context, null, defaults.unknown, 'styles defaults', 'defaults');
    }

    const items = catalog.items;

    for (const entry of items.entries()) {
        const at = 'styles.' + boundedKey(entry[0]);

        if (!context.spendRegistry(at, 8)) {
            return;
        }

        if (entry[0].length === 0 || entry[0].length > KEY_MAX) {
            context.add(
                CODE.idMalformed,
                SEVERITY_ERROR,
                'a style key must be a document-wide identifier: 1-64 characters of letters, digits, \u0027_\u0027, \u0027-\u0027, \u0027.\u0027 or \u0027:\u0027.',
                boundedPath(at),
            );

            continue;
        }

        context.styleIds.add(entry[0]);

        if (KNOWN_STYLE_TYPES.indexOf(entry[1].type) < 0) {
            continue;
        }

        registerStyleKind(context, entry[0], entry[1].type);
    }

    for (const entry of items.entries()) {
        if (entry[0].length === 0 || entry[0].length > KEY_MAX) {
            continue;
        }

        const at = 'styles.' + entry[0];
        const style = entry[1];
        const cost = 24 + 2 * style.marks.length + conditionCost(style.conditions);

        if (!context.spendRegistry(at, cost)) {
            return;
        }

        validateStyleEntry(context, entry[0], style, at);
    }

    if (context.budgetReported) {
        return;
    }

    for (const entry of items.entries()) {
        if (entry[0].length === 0 || entry[0].length > KEY_MAX) {
            continue;
        }

        const style = entry[1];
        let edges = 0;

        if (style.basedOn !== null) {
            edges += 2;
        }

        if (style.next !== null) {
            edges += 2;
        }

        if (style.link !== null) {
            edges += 2;
        }

        if (edges > 0 && !context.spendRegistry('styles.' + entry[0], edges)) {
            return;
        }

        validateStyleReferences(context, entry[0], style, items);
    }

    detectInheritanceCycles(context, items);
}

function registerStyleKind(context: ValidationContext, key: string, type: string): void {
    if (type === 'paragraph') {
        context.paragraphStyleIds.add(key);
    } else if (type === 'character') {
        context.characterStyleIds.add(key);
    } else if (type === 'table') {
        context.tableStyleIds.add(key);
    } else if (type === 'list') {
        context.listStyleIds.add(key);
    }
}

function conditionCost(conditions: StyleConditionsModel | null): number {
    if (conditions === null) {
        return 0;
    }

    const slots = [conditions.firstRow, conditions.lastRow, conditions.firstCol, conditions.lastCol, conditions.bandedRows, conditions.bandedCols, conditions.topLeft, conditions.topRight, conditions.bottomLeft, conditions.bottomRight];
    let present = 0;
    let borders = 0;
    let marks = 0;

    for (const slot of slots) {
        if (slot === null) {
            continue;
        }

        present += 1;

        if (slot.borders !== null) {
            borders += 1;
        }

        marks += slot.marks.length;
    }

    return 2 + 4 * present + 2 * borders + 2 * marks;
}

function validateStyleEntry(context: ValidationContext, key: string, style: StyleDefinitionModel, at: string): void {
    if (key.length === 0 || !isNodeId(key)) {
        context.add(
            CODE.idMalformed,
            SEVERITY_ERROR,
            'a style key must be a document-wide identifier: 1-64 characters of letters, digits, \u0027_\u0027, \u0027-\u0027, \u0027.\u0027 or \u0027:\u0027.',
            boundedPath(at),
        );
    }

    if (KNOWN_STYLE_TYPES.indexOf(style.type) < 0) {
        context.add(CODE.styleTypeInvalid, SEVERITY_ERROR, 'a style kind must be paragraph, character, table or list.', at + ' type');
    }

    const paragraph = style.type === 'paragraph';
    const character = style.type === 'character';
    const table = style.type === 'table';
    const list = style.type === 'list';

    ownership(context, at, CODE.stylePayloadInvalid, 'format', style.format !== null, paragraph || character, key);
    ownership(context, at, CODE.stylePayloadInvalid, 'tableFormat', style.tableFormat !== null, table, key);
    ownership(context, at, CODE.stylePayloadInvalid, 'listFormat', style.listFormat !== null, list, key);
    ownership(context, at, CODE.stylePayloadInvalid, 'conditions', style.conditions !== null, table, key);

    if (style.format !== null) {
        formatFindings(context, at + ' format', style.format);
        resolveStyleNumbering(context, key, style.format, at + ' format numbering');
    }

    if (style.tableFormat !== null) {
        tableFormatFindings(context, at + ' tableFormat', style.tableFormat);
    }

    listFormatFindings(context, at + ' listFormat', style.listFormat);

    if (style.builtin.length > 0) {
        if (!isKnownStyleBuiltin(style.builtin)) {
            context.add(
                CODE.styleBuiltinUnknown,
                SEVERITY_WARNING,
                'the builtin name ' + boundedKey(style.builtin) + ' is not one the approved draft defines; it is preserved as authored.',
                at + ' builtin',
            );
        } else if (context.styleBuiltins.has(style.builtin)) {
            context.add(
                CODE.styleBuiltinConflict,
                SEVERITY_ERROR,
                'two styles claim the builtin ' + boundedKey(style.builtin) + '; a builtin identity names at most one style.',
                at + ' builtin',
            );
        } else {
            context.styleBuiltins.add(style.builtin);
        }
    }

    if (style.conditions !== null) {
        validateConditions(context, key, style.conditions, at + ' conditions');
    }

    validateMarkSet(context, style.marks, at);
    validateCarriers(context, style.x, style.unknown, at, 'style');
}

function resolveStyleNumbering(context: ValidationContext, key: string, format: ParagraphFormatModel, at: string): void {
    const numbering = format.numbering;

    if (numbering === null) {
        return;
    }

    if (numbering.numberingId.length === 0 || !context.numberingIds.has(numbering.numberingId)) {
        context.add(CODE.danglingReference, SEVERITY_ERROR, 'a style\u0027s format.numbering must name a numbering definition the document declares.', at + ' numberingId');

        return;
    }

    if (numbering.level < 0 || numbering.level > 8 || !context.numberingLevels.has(levelKey(numbering.numberingId, numbering.level))) {
        context.add(
            CODE.numberingLevelInvalid,
            SEVERITY_ERROR,
            'the numbering definition ' + boundedKey(numbering.numberingId) + ' does not declare level ' + numbering.level + '.',
            at + ' level',
        );
    }
}

function validateConditions(context: ValidationContext, key: string, conditions: StyleConditionsModel, at: string): void {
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
        validateCondition(context, key, slot.condition, at + ' ' + slot.name);
    }
}

function validateCondition(context: ValidationContext, key: string, condition: StyleConditionModel | null, at: string): void {
    if (condition === null) {
        return;
    }

    if (condition.format !== null) {
        formatFindings(context, at + ' format', condition.format);
    }

    if (condition.background !== null && !isColorWellFormed(condition.background)) {
        context.add(CODE.colorInvalid, SEVERITY_ERROR, 'a style condition background must be a well-formed colour value.', at + ' background');
    }

    if (condition.borders !== null) {
        validateStyleBorderSet(context, key, condition.borders, at + ' borders');
    }

    validateMarkSet(context, condition.marks, at);
    validateCarriers(context, null, condition.unknown, at, 'condition');
}

function validateStyleBorderSet(context: ValidationContext, key: string, borders: TableBordersModel, at: string): void {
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
        validateStyleBorder(context, key, side.border, at + ' ' + side.name);
    }
}

function validateStyleBorder(context: ValidationContext, key: string, border: TableBorderModel | null, at: string): void {
    if (border === null) {
        return;
    }

    if (border.style.length === 0 || !isNodeId(border.style)) {
        context.add(
            CODE.tableBorderInvalid,
            SEVERITY_ERROR,
            'A border must name a style such as single or none; the draft does not enumerate the vocabulary, so the name is kept as authored.',
            at,
        );
    }

    if (border.color !== null && !isColorWellFormed(border.color)) {
        context.add(CODE.colorInvalid, SEVERITY_ERROR, 'A border colour must be a well-formed colour value.', at);
    }
}

function validateStyleReferences(context: ValidationContext, key: string, style: StyleDefinitionModel, items: Map<string, StyleDefinitionModel>): void {
    if (style.basedOn !== null) {
        if (!items.has(style.basedOn)) {
            context.add(
                CODE.danglingReference,
                SEVERITY_ERROR,
                'the basedOn style ' + boundedKey(style.basedOn) + ' is not declared; inheritance is not invented and no fallback is applied.',
                'styles.' + key + ' basedOn',
            );
        } else {
            const parent = items.get(style.basedOn);

            if (parent !== undefined && parent !== null && parent.type !== style.type) {
                context.add(CODE.styleKindMismatch, SEVERITY_ERROR, 'basedOn must name a style of the same kind; inheritance does not cross kinds.', 'styles.' + key + ' basedOn');
            }
        }
    }

    if (style.next !== null) {
        if (!context.styleIds.has(style.next)) {
            context.add(CODE.danglingReference, SEVERITY_ERROR, 'the next style ' + boundedKey(style.next) + ' is not declared.', 'styles.' + key + ' next');
        } else if (!context.paragraphStyleIds.has(style.next)) {
            context.add(CODE.styleKindMismatch, SEVERITY_ERROR, 'next names the style the following paragraph takes, so it must name a paragraph style.', 'styles.' + key + ' next');
        }
    }

    if (style.link !== null) {
        if (!context.styleIds.has(style.link)) {
            context.add(CODE.danglingReference, SEVERITY_ERROR, 'the linked style ' + boundedKey(style.link) + ' is not declared.', 'styles.' + key + ' link');

            return;
        }

        context.styleLinks.add(key);

        if (style.type === 'paragraph') {
            if (!context.characterStyleIds.has(style.link)) {
                context.add(CODE.styleKindMismatch, SEVERITY_ERROR, 'a paragraph style links a character style, which is what a linked run such as a hyperlink carries.', 'styles.' + key + ' link');
            }
        } else if (style.type === 'character') {
            if (!context.paragraphStyleIds.has(style.link)) {
                context.add(CODE.styleKindMismatch, SEVERITY_ERROR, 'a character style links the paragraph style it belongs to.', 'styles.' + key + ' link');
            }
        } else if (!context.paragraphStyleIds.has(style.link) && !context.characterStyleIds.has(style.link)) {
            context.add(CODE.styleKindMismatch, SEVERITY_ERROR, 'a table or list style links a paragraph or character style.', 'styles.' + key + ' link');
        }
    }
}

function detectInheritanceCycles(context: ValidationContext, items: Map<string, StyleDefinitionModel>): void {
    const state = new Map<string, number>();
    const stack: string[] = [];

    for (const start of items.keys()) {
        if (state.has(start)) {
            continue;
        }

        stack.push(start);
        state.set(start, 1);

        while (stack.length > 0) {
            const key = stack[stack.length - 1];
            const definition = items.get(key);
            const basedOn = definition === undefined || definition === null ? null : definition.basedOn;
            let finished = true;

            if (basedOn !== null && items.has(basedOn)) {
                const at = 'styles.' + boundedKey(key) + ' basedOn';

                if (!context.spendRegistry(at, 2)) {
                    return;
                }

                const parentState = state.has(basedOn) ? state.get(basedOn) as number : 0;

                if (parentState === 1) {
                    context.add(
                        CODE.cycleDetected,
                        SEVERITY_ERROR,
                        'the basedOn chain through ' + boundedKey(basedOn) + ' returns to a style already on the inheritance path; inheritance stops there.',
                        at,
                    );

                    state.set(key, 2);
                    stack.pop();

                    continue;
                }

                if (parentState === 0) {
                    state.set(basedOn, 1);
                    stack.push(basedOn);
                    finished = false;
                }
            }

            if (finished) {
                state.set(key, 2);
                stack.pop();
            }
        }

        stack.length = 0;
    }
}

// ---------------------------------------------------------------------------
// Blocks, inline content and the content walk.

function blockContentIsAllowed(type: string): boolean {
    return type === 'paragraph' || type === 'heading' || type === 'code' || isExtensionName(type);
}

function blockBlocksAreAllowed(type: string): boolean {
    return type === 'blockquote' || type === 'group' || isExtensionName(type);
}

function blockFormatIsAllowed(type: string): boolean {
    return (
        type === 'paragraph'
        || type === 'heading'
        || type === 'blockquote'
        || type === 'code'
        || type === 'horizontalRule'
        || type === 'pageBreak'
        || type === 'group'
    );
}

function validateBlockPayload(context: ValidationContext, node: BlockModel, path: string): void {
    const type = node.type;

    ownership(context, path, CODE.blockPayloadInvalid, 'content', node.content.length > 0, blockContentIsAllowed(type), node.id);
    ownership(context, path, CODE.blockPayloadInvalid, 'blocks', node.blocks.length > 0, blockBlocksAreAllowed(type), node.id);
    ownership(context, path, CODE.blockPayloadInvalid, 'level', node.level !== 0, type === 'heading', node.id);
    ownership(context, path, CODE.blockPayloadInvalid, 'quoteStyle', node.quoteStyle.length > 0, type === 'blockquote', node.id);
    ownership(context, path, CODE.blockPayloadInvalid, 'quoteCitation', node.quoteCitation.length > 0, type === 'blockquote', node.id);
    ownership(context, path, CODE.blockPayloadInvalid, 'codeLanguage', node.codeLanguage.length > 0, type === 'code', node.id);
    ownership(context, path, CODE.blockPayloadInvalid, 'showLineNumbers', node.showLineNumbers, type === 'code', node.id);
    ownership(context, path, CODE.blockPayloadInvalid, 'wrap', node.wrap, type === 'code', node.id);
    ownership(context, path, CODE.blockPayloadInvalid, 'name', node.name.length > 0, type === 'group', node.id);
    ownership(context, path, CODE.blockPayloadInvalid, 'hidden', node.hidden, type === 'group', node.id);
    ownership(context, path, CODE.blockPayloadInvalid, 'protected', node.protected, type === 'group', node.id);
    ownership(context, path, CODE.blockPayloadInvalid, 'description', node.description.length > 0, type === 'opaque' || isExtensionName(type), node.id);
    ownership(context, path, CODE.blockPayloadInvalid, 'fallback', node.fallback.length > 0, type === 'opaque' || isExtensionName(type), node.id);
    ownership(context, path, CODE.blockPayloadInvalid, 'format', node.format !== null, blockFormatIsAllowed(type), node.id);
    ownership(context, path, CODE.blockPayloadInvalid, 'ordered', node.ordered, type === 'list' || isExtensionName(type), node.id);
    ownership(context, path, CODE.blockPayloadInvalid, 'numberingId', node.numberingId !== null, type === 'list' || isExtensionName(type), node.id);
    ownership(context, path, CODE.blockPayloadInvalid, 'start', node.start !== null, type === 'list' || isExtensionName(type), node.id);
    ownership(context, path, CODE.blockPayloadInvalid, 'restart', node.restart, type === 'list' || isExtensionName(type), node.id);
    ownership(context, path, CODE.blockPayloadInvalid, 'listFormat', node.listFormat !== null, type === 'list' || isExtensionName(type), node.id);
    ownership(context, path, CODE.blockPayloadInvalid, 'items', node.items.length > 0, type === 'list' || isExtensionName(type), node.id);
    ownership(context, path, CODE.blockPayloadInvalid, 'columns', node.columns.length > 0, type === 'table' || isExtensionName(type), node.id);
    ownership(context, path, CODE.blockPayloadInvalid, 'rows', node.rows.length > 0, type === 'table' || isExtensionName(type), node.id);
    ownership(context, path, CODE.blockPayloadInvalid, 'tableFormat', node.tableFormat !== null, type === 'table' || isExtensionName(type), node.id);
    ownership(context, path, CODE.blockPayloadInvalid, 'image', node.image !== null, type === 'image' || isExtensionName(type), node.id);

    if (type === 'heading' && (node.level < 1 || node.level > 9)) {
        context.add(CODE.headLevelInvalid, SEVERITY_ERROR, 'A heading block must carry a level between 1 and 9.', path);
    }

    if ((type === 'blockquote' || type === 'group') && node.blocks.length === 0) {
        context.add(CODE.blockPayloadInvalid, SEVERITY_ERROR, 'A container block must hold at least one child block.', path);
    }

    if (type === 'opaque' && node.kind.length === 0) {
        context.add(CODE.opaqueIncomplete, SEVERITY_ERROR, 'An opaque block must name the source kind it stands for.', path);
    }

    if (type === 'opaque' && node.kind.length > 0) {
        context.add(CODE.capabilityDeferred, SEVERITY_WARNING, 'The opaque kind is kept in memory; M1 does not convert it.', path);
    }

    if (type === 'pageBreak' && KNOWN_PAGE_BREAK_KINDS.indexOf(node.kind) < 0) {
        context.add(CODE.pageBreakKindInvalid, SEVERITY_ERROR, 'A page break must be page or column.', path);
    }

    if (node.quoteStyle.length > 0 && KNOWN_QUOTE_STYLES.indexOf(node.quoteStyle) < 0) {
        context.add(CODE.quoteStyleInvalid, SEVERITY_ERROR, 'An unknown quote style cannot be rendered.', path);
    }

    if (type === 'code' && node.content.length === 0) {
        context.add(CODE.blockPayloadInvalid, SEVERITY_ERROR, 'A code block must carry its text.', path);
    }

    if (type === 'code') {
        for (let index = 0; index < node.content.length; index += 1) {
            if (node.content[index].type !== 'text') {
                context.add(CODE.inlineNotAllowed, SEVERITY_ERROR, 'A code block holds text runs only.', path + '.content[' + index + ']');
            }
        }
    }

    if (node.format !== null) {
        if (node.format.numbering !== null) {
            context.add(CODE.numberingFieldMisplaced, SEVERITY_ERROR, 'The format.numbering field belongs to a style, not a block.', path);
        }

        formatFindings(context, path, node.format);
    }

    if (node.layout !== null) {
        blockLayoutFindings(context, node, path, node.layout);
    }

    if (type === 'image' || node.image !== null) {
        validateImagePlacement(context, node.image, path);
    }

    validateCarriers(context, node.x, node.unknown, path, 'block');

    if (isExtensionName(type)) {
        if (!isWellFormedExtensionName(type)) {
            context.add(CODE.extensionNameInvalid, SEVERITY_WARNING, 'An extension block type must be written ext:<vendor>.<name>.', path);
        }

        context.add(CODE.capabilityDeferred, SEVERITY_WARNING, 'The extension block is preserved; M1 does not render it.', path);
    }
}

function blockLayoutFindings(context: ValidationContext, node: BlockModel, path: string, layout: BlockLayoutModel): void {
    if (layout.align.length > 0 && KNOWN_BOX_ALIGNMENTS.indexOf(layout.align) < 0) {
        context.add(CODE.layoutInvalid, SEVERITY_ERROR, 'An unknown box alignment cannot be applied.', path);
    }

    lengthFinding(context, path, 'layout.width', layout.width);
    lengthFinding(context, path, 'layout.height', layout.height);
    lengthFinding(context, path, 'layout.margin', layout.margin);

    if (layout.display.length > 0 && KNOWN_IMAGE_DISPLAYS.indexOf(layout.display) < 0) {
        context.add(CODE.layoutInvalid, SEVERITY_ERROR, 'An unknown image display preset cannot be applied.', path);
    }

    if (layout.display.length > 0 && node.type !== 'image') {
        context.add(CODE.layoutInvalid, SEVERITY_ERROR, 'A display preset belongs to an image block.', path);
    }
}

function validateInlineItem(context: ValidationContext, item: InlineItemModel, path: string, limits: ModelLimits): void {
    const isExtension = isExtensionName(item.type);

    if (KNOWN_INLINE_TYPES.indexOf(item.type) < 0 && !isExtension) {
        context.add(CODE.inlineTypeUnknown, SEVERITY_WARNING, 'The inline type is not in the draft; it is kept as opaque content.', path);
    }

    if (isExtension && !isWellFormedExtensionName(item.type)) {
        context.add(CODE.extensionNameInvalid, SEVERITY_WARNING, 'An extension inline type must be written ext:<vendor>.<name>.', path);
    }

    ownership(context, path, CODE.blockPayloadInvalid, 'text', item.text.length > 0, item.type === 'text', null);
    ownership(context, path, CODE.blockPayloadInvalid, 'marks', item.marks.length > 0, item.type === 'text', null);
    ownership(context, path, CODE.blockPayloadInvalid, 'kind', item.kind.length > 0, item.type === 'lineBreak' || item.type === 'opaque', null);
    ownership(context, path, CODE.blockPayloadInvalid, 'clear', item.clear.length > 0, item.type === 'lineBreak', null);
    ownership(context, path, CODE.blockPayloadInvalid, 'image', item.image !== null, item.type === 'image', null);
    ownership(context, path, CODE.blockPayloadInvalid, 'noteId', item.noteId.length > 0, item.type === 'noteRef', null);
    ownership(context, path, CODE.blockPayloadInvalid, 'description', item.description.length > 0, item.type === 'opaque' || isExtension, null);

    if (item.type === 'text') {
        textFindings(context, item, path, limits);
    }

    if (item.type === 'lineBreak') {
        if (item.kind.length > 0 && KNOWN_LINE_BREAK_KINDS.indexOf(item.kind) < 0) {
            context.add(CODE.inlineKindInvalid, SEVERITY_ERROR, 'A line break must be line, page or column.', path);
        }

        if (item.clear.length > 0 && KNOWN_LINE_BREAK_CLEARS.indexOf(item.clear) < 0) {
            context.add(CODE.inlineKindInvalid, SEVERITY_ERROR, 'A line break clear must be none, left, right or all.', path);
        }
    }

    if (item.type === 'opaque' && item.kind.length === 0) {
        context.add(CODE.opaqueIncomplete, SEVERITY_ERROR, 'An opaque inline node must name the source kind it stands for.', path);
    }

    if (item.type === 'text') {
        validateMarkSet(context, item.marks, path);
    }

    if (item.marks.length > 0 && item.type !== 'text') {
        context.add(CODE.inlineMarkUnsupported, SEVERITY_ERROR, 'Marks apply to text runs only.', path);
    }

    if (item.type === 'image') {
        validateImagePlacement(context, item.image, path);
    }

    validateCarriers(context, item.x, item.unknown, path, 'inline');

    if (isExtension || DEFERRED_INLINE_TYPES.indexOf(item.type) >= 0 || RESERVED_INLINE_TYPES.indexOf(item.type) >= 0) {
        context.add(CODE.capabilityDeferred, SEVERITY_WARNING, 'The inline node is preserved; M1 does not render it.', path);
    }
}

function textFindings(context: ValidationContext, item: InlineItemModel, path: string, limits: ModelLimits): void {
    if (item.text.length === 0) {
        context.add(CODE.textEmpty, SEVERITY_WARNING, 'An empty text run carries no content; drop it or keep the paragraph empty.', path);
    }

    for (let index = 0; index < item.text.length; index += 1) {
        const character = item.text[index];

        if (character === '\n' || character === '\r') {
            context.add(CODE.textNewline, SEVERITY_ERROR, 'A newline inside a text run is a lineBreak node, not a character.', path);

            return;
        }
    }

    if (countCodePoints(item.text) > limits.maxTextRunCodePoints) {
        context.add(CODE.limitExceeded, SEVERITY_ERROR, 'The text run exceeds the configured code-point budget.', path);
    }
}

function validateListBlock(context: ValidationContext, node: BlockModel, path: string): void {
    if (node.numberingId !== null && !context.numberingIds.has(node.numberingId)) {
        context.add(
            CODE.danglingReference,
            SEVERITY_ERROR,
            'the numberingId ' + boundedKey(node.numberingId) + ' names no numbering definition the document declares.',
            path + ' numberingId',
        );
    }

    validateInstanceReference(context, node, path);

    if (node.start !== null && node.start < 0) {
        context.add(
            CODE.listStartInvalid,
            SEVERITY_ERROR,
            'a list start must be a nonnegative number when authored; Word startAt values below zero are not representable in M1.',
            path + ' start',
        );
    }

    listFormatFindings(context, path, node.listFormat);
}

function validateInstanceReference(context: ValidationContext, node: BlockModel, path: string): void {
    const instanceId = node.numberingInstanceId;

    if (instanceId === null) {
        return;
    }

    if (!context.numberingInstanceIds.has(instanceId)) {
        context.add(
            CODE.danglingReference,
            SEVERITY_ERROR,
            'the numberingInstanceId ' + boundedKey(instanceId) + ' names no numbering instance the document declares.',
            path + ' numberingInstanceId',
        );

        return;
    }

    const inherited = context.numberingInstanceDefinitions.get(instanceId);

    if (inherited === null || inherited === undefined || node.numberingId === null || inherited === node.numberingId) {
        return;
    }

    context.add(
        CODE.numberingInstanceMismatch,
        SEVERITY_ERROR,
        'the list names the definition ' + boundedKey(node.numberingId) + ' while the instance ' + boundedKey(instanceId) + ' inherits ' + boundedKey(inherited) + '.',
        path + ' numberingInstanceId',
    );
}

function checkNodeId(context: ValidationContext, id: string, path: string): void {
    if (!isNodeId(id)) {
        context.add(CODE.idMalformed, SEVERITY_ERROR, 'an ID must be 1-64 characters from A-Z a-z 0-9 _ - . :.', path);

        return;
    }

    if (context.seenIds.has(id)) {
        context.add(CODE.duplicateId, SEVERITY_ERROR, 'IDs must be unique across the whole document, not only within one collection.', path);

        return;
    }

    context.seenIds.add(id);
}

// The canonical v2 envelope, re-checked at runtime. `DocumentModel` declares the envelope as
// literal types, but a type is a compile-time guard only: a model can be assembled by hand,
// mutated by a caller, or reach the engine through an untyped host boundary, so the values are
// read through an untyped view and refused when they are not canonical. WebEditor v2 has no
// transitional or v1 acceptance anywhere (ADR-007), so this refusal is the whole contract.
export function rejectNonCanonicalEnvelope(model: DocumentModel): Finding[] {
    const raw = model as unknown;
    const found: Finding[] = [];

    if (raw === null || typeof raw !== 'object') {
        found.push({
            code: CODE.envelopeUnsupported,
            severity: SEVERITY_ERROR,
            message: 'a document model must be an object carrying the canonical v2 envelope; a non-object reached the validator, so validity cannot be established.',
            path: null,
        });

        return found;
    }

    const shape = raw as Record<string, unknown>;
    const schema = shape.schema;
    const version = shape.version;
    const minor = shape.minor;
    const layout = shape.layout;
    const sections = shape.sections;
    const features = shape.features;

    if (typeof schema !== 'string' || schema !== CANONICAL_SCHEMA) {
        const why = typeof schema === 'string' && schema === 'we-content'
            ? 'the schema we-content names a v1 document; WebEditor v2 reads canonical v2 only, so the document is refused rather than migrated.'
            : 'schema must be djson; a model whose schema is not the canonical identifier is refused rather than emitted.';

        found.push({ code: CODE.envelopeUnsupported, severity: SEVERITY_ERROR, message: why, path: 'schema' });
    }

    if (typeof version !== 'number' || !Number.isSafeInteger(version) || version !== CANONICAL_VERSION) {
        const why = typeof version === 'number' && version === 1
            ? 'version 1 is a v1 document; WebEditor v2 reads canonical v2 only, so the document is refused rather than migrated.'
            : 'version must be 2; a model whose version is not the canonical major version is refused rather than emitted.';

        found.push({ code: CODE.envelopeUnsupported, severity: SEVERITY_ERROR, message: why, path: 'version' });
    }

    if (typeof minor !== 'number' || !Number.isSafeInteger(minor) || minor < 0) {
        found.push({ code: CODE.envelopeUnsupported, severity: SEVERITY_ERROR, message: 'minor must be a nonnegative integer; M1 accepts the r0.4 baseline only.', path: 'minor' });
    }

    if (typeof layout !== 'string' || layout !== CANONICAL_LAYOUT) {
        found.push({ code: CODE.layoutUnsupported, severity: SEVERITY_ERROR, message: 'M1 validates flow documents only; a model whose layout is not flow belongs to a later milestone and is refused rather than emitted.', path: 'layout' });
    }

    if (!Array.isArray(sections)) {
        found.push({ code: CODE.envelopeUnsupported, severity: SEVERITY_ERROR, message: 'a canonical v2 flow document carries a sections array; a model without one is refused rather than emitted.', path: 'sections' });
    }

    if (!Array.isArray(features)) {
        found.push({ code: CODE.envelopeUnsupported, severity: SEVERITY_ERROR, message: 'features must be an array of declared capability names.', path: 'features' });
    }

    return found;
}

// A model that never went through the loader can promise a container the runtime value does not
// provide. The pass dereferences these containers directly, so they are checked before the walk
// starts: a shape fault is reported with the existing envelope code and the model is refused,
// rather than throwing part way through the pass or recursing into a value that cannot be walked.
function rejectMalformedModel(model: DocumentModel): Finding[] {
    const shape = model as unknown as Record<string, unknown>;
    const found: Finding[] = [];

    const fault = (path: string, expected: string): void => {
        found.push({
            code: CODE.envelopeUnsupported,
            severity: SEVERITY_ERROR,
            message: path + ' must be ' + expected + '; a model whose shape the validator cannot walk is refused rather than walked.',
            path: path,
        });
    };

    const meta = shape.meta;

    if (meta === null || typeof meta !== 'object') {
        fault('meta', 'an object carrying the canonical metadata fields');
    } else {
        const metaShape = meta as Record<string, unknown>;

        for (const name of ['title', 'subject', 'description', 'category', 'language', 'created', 'modified', 'lastModifiedBy']) {
            if (typeof metaShape[name] !== 'string') {
                fault('meta.' + name, 'a string');
            }
        }

        for (const name of ['keywords', 'authors', 'custom']) {
            if (!Array.isArray(metaShape[name])) {
                fault('meta.' + name, 'an array');
            }
        }

        if (typeof metaShape.revision !== 'number') {
            fault('meta.revision', 'a number');
        }

        if (Array.isArray(metaShape.custom)) {
            const custom = metaShape.custom as unknown[];

            for (let index = 0; index < custom.length; index += 1) {
                const entry = custom[index];

                if (entry === null || typeof entry !== 'object') {
                    fault('meta.custom[' + index + ']', 'an object carrying name, kind and value');
                    break;
                }
            }
        }
    }

    const settings = shape.settings;

    if (settings !== null && settings !== undefined && typeof settings !== 'object') {
        fault('settings', 'null or an object carrying the document settings');
    } else if (settings !== null && settings !== undefined) {
        const settingsShape = settings as Record<string, unknown>;

        for (const name of ['defaultLanguage', 'direction']) {
            if (typeof settingsShape[name] !== 'string') {
                fault('settings.' + name, 'a string');
            }
        }

        if (!Array.isArray(settingsShape.extensions)) {
            fault('settings.extensions', 'an array of extension declarations');
        } else {
            for (const declaration of settingsShape.extensions as unknown[]) {
                if (declaration === null || typeof declaration !== 'object') {
                    fault('settings.extensions', 'an object carrying the declaration name');
                    break;
                }
            }
        }
    }

    if (shape.styles !== null && shape.styles !== undefined && typeof shape.styles !== 'object') {
        fault('styles', 'null or an object carrying the style catalog');
    }

    for (const name of ['numbering', 'numberingInstances', 'resources']) {
        const value = shape[name];

        if (value !== null && value !== undefined && !(value instanceof Map)) {
            fault(name, 'null or a Map keyed by registry id');
        }
    }

    for (const name of ['x', 'unknown']) {
        const value = shape[name];

        if (value !== null && value !== undefined && !(value instanceof Map)) {
            fault(name, 'null or a Map of preserved carriers');
        } else if (value instanceof Map) {
            for (const entry of value.values()) {
                if (entry === null || typeof entry !== 'object') {
                    fault(name, 'a Map whose values are carrier objects');
                    break;
                }
            }
        }
    }

    const sections = shape.sections;

    if (!Array.isArray(sections)) {
        fault('sections', 'an array of sections');
    } else {
        for (let index = 0; index < sections.length; index += 1) {
            const section = sections[index] as unknown;

            if (section === null || typeof section !== 'object') {
                fault('sections[' + index + ']', 'an object carrying the section id and its blocks');
                break;
            }

            const sectionShape = section as Record<string, unknown>;

            if (typeof sectionShape.id !== 'string') {
                fault('sections[' + index + '].id', 'a string');
            }

            for (const name of ['x', 'unknown']) {
                const carrier = sectionShape[name];

                if (carrier !== null && carrier !== undefined && !(carrier instanceof Map)) {
                    fault('sections[' + index + '].' + name, 'null or a Map of preserved carriers');
                }
            }

            const blocks = sectionShape.blocks;

            if (!Array.isArray(blocks)) {
                fault('sections[' + index + '].blocks', 'an array of blocks');
                break;
            }

            for (let blockIndex = 0; blockIndex < blocks.length; blockIndex += 1) {
                const block = blocks[blockIndex] as unknown;

                if (block === null || typeof block !== 'object') {
                    fault('sections[' + index + '].blocks[' + blockIndex + ']', 'an object carrying the block id and type');
                    break;
                }

                const blockShape = block as Record<string, unknown>;

                for (const name of ['x', 'unknown']) {
                    const carrier = blockShape[name];

                    if (carrier !== null && carrier !== undefined && !(carrier instanceof Map)) {
                        fault('sections[' + index + '].blocks[' + blockIndex + '].' + name, 'null or a Map of preserved carriers');
                    }
                }
            }
        }
    }

    return found;
}

export function validateDocument(model: DocumentModel, limits: ModelLimits, maxDiagnostics: number): { valid: boolean; diagnostics: Finding[]; nodeCount: number; truncated: boolean } {
    const context = new ValidationContext(limits, maxDiagnostics);
    const found = context.found;

    for (const finding of rejectInvalidModelSettings(limits, limits)) {
        context.add(finding.code, finding.severity, finding.message, finding.path);
    }

    for (const finding of rejectNonCanonicalEnvelope(model)) {
        context.add(finding.code, finding.severity, finding.message, finding.path);
    }

    const malformed = rejectMalformedModel(model);

    for (const finding of malformed) {
        context.add(finding.code, finding.severity, finding.message, finding.path);
    }

    if (malformed.length > 0) {
        return { valid: false, diagnostics: context.found, nodeCount: 0, truncated: context.truncated };
    }

    const featureNames = Array.isArray(model.features) ? model.features : [];

    for (let index = 0; index < featureNames.length; index += 1) {
        if (KNOWN_FEATURES.indexOf(featureNames[index]) < 0) {
            context.add(
                CODE.featureUnknown,
                SEVERITY_WARNING,
                'features[' + index + '] names a capability the draft does not define; a reader may open the document read-only.',
                'features[' + index + ']',
            );
        }
    }

    if (model.settings !== null) {
        if (model.settings.direction.length > 0 && KNOWN_DIRECTIONS.indexOf(model.settings.direction) < 0) {
            context.add(CODE.settingsInvalid, SEVERITY_ERROR, 'settings.direction must be ltr or rtl.', 'settings.direction');
        }

        const tabStop = model.settings.defaultTabStop;

        if (tabStop !== null && (!Number.isFinite(tabStop.value) || tabStop.unit !== 'pt' || tabStop.value < 0)) {
            context.add(
                CODE.lengthInvalid,
                SEVERITY_ERROR,
                'settings.defaultTabStop must be a finite, nonnegative length in points.',
                'settings.defaultTabStop',
            );
        }

        if (model.settings.defaultLanguage.length > 0 && !isLanguageTag(model.settings.defaultLanguage)) {
            context.add(CODE.languageInvalid, SEVERITY_WARNING, 'settings.defaultLanguage must be a BCP 47 language tag.', 'settings.defaultLanguage');
        }

        const declaredNames = new Set<string>();

        for (let index = 0; index < model.settings.extensions.length; index += 1) {
            const declaration: ExtensionDeclaration = model.settings.extensions[index];
            const at = 'settings.extensions[' + index + ']';

            if (!isWellFormedExtensionName(declaration.name)) {
                context.add(CODE.extensionNameInvalid, SEVERITY_WARNING, 'an extension declaration must be written ext:<vendor>.<name>.', at + ' name');
            } else if (declaredNames.has(declaration.name)) {
                context.add(CODE.duplicateId, SEVERITY_ERROR, 'two settings.extensions declarations name the same extension.', at + ' name');
            } else {
                declaredNames.add(declaration.name);
            }
        }

        validateCarriers(context, model.settings.x, model.settings.unknown, 'settings', 'settings');
    }

    const meta = model.meta;

    if (meta.created.length > 0 && !isIso8601Utc(meta.created)) {
        context.add(CODE.metaInvalid, SEVERITY_ERROR, 'meta.created must be an ISO 8601 UTC timestamp (yyyy-MM-ddTHh:mm:ssZ).', 'meta.created');
    }

    if (meta.modified.length > 0 && !isIso8601Utc(meta.modified)) {
        context.add(CODE.metaInvalid, SEVERITY_ERROR, 'meta.modified must be an ISO 8601 UTC timestamp (yyyy-MM-ddTHh:mm:ssZ).', 'meta.modified');
    }

    if (meta.language.length > 0 && !isLanguageTag(meta.language)) {
        context.add(CODE.languageInvalid, SEVERITY_WARNING, 'meta.language must be a BCP 47 language tag.', 'meta.language');
    }

    for (let index = 0; index < meta.custom.length; index += 1) {
        const property: MetaEntry = meta.custom[index];
        const at = 'meta.custom[' + index + ']';

        if (property.name.length === 0) {
            context.add(CODE.metaInvalid, SEVERITY_ERROR, 'meta.custom entries must carry a name.', at);
        }

        if (KNOWN_CUSTOM_KINDS.indexOf(property.kind) < 0) {
            context.add(CODE.metaInvalid, SEVERITY_ERROR, 'meta.custom values carry a kind of text, number or boolean.', at + '.kind');
        }

        if (property.kind === 'number' && !isNumberToken(property.value)) {
            context.add(CODE.metaInvalid, SEVERITY_ERROR, 'a number meta.custom value must be exactly one JSON number token.', at);
        }

        if (property.kind === 'boolean' && property.value !== 'true' && property.value !== 'false') {
            context.add(CODE.metaInvalid, SEVERITY_ERROR, 'a boolean meta.custom value is written as true or false.', at);
        }
    }

    validateNumberingRegistry(context, model.numbering);
    validateNumberingInstances(context, model.numberingInstances);
    validateResourceRegistry(context, model.resources);
    validateStyleCatalog(context, model.styles);

    validateCarriers(context, model.x, model.unknown, 'document', 'document');

    const nodeCount = addContentFindings(context, model);

    let valid = !context.truncated;

    for (const finding of found) {
        if (finding.severity === SEVERITY_ERROR) {
            valid = false;
            break;
        }
    }

    return { valid, diagnostics: found, nodeCount, truncated: context.truncated };
}

function isNumberToken(value: string): boolean {
    let index = 0;

    if (index < value.length && value[index] === '-') {
        index += 1;
    }

    if (index >= value.length) {
        return false;
    }

    const first = value[index];

    if (first === '0') {
        index += 1;
    } else if (first >= '1' && first <= '9') {
        while (index < value.length && value[index] >= '0' && value[index] <= '9') {
            index += 1;
        }
    } else {
        return false;
    }

    if (index < value.length && value[index] === '.') {
        index += 1;
        const start = index;

        while (index < value.length && value[index] >= '0' && value[index] <= '9') {
            index += 1;
        }

        if (index === start) {
            return false;
        }
    }

    if (index < value.length && (value[index] === 'e' || value[index] === 'E')) {
        index += 1;

        if (index < value.length && (value[index] === '+' || value[index] === '-')) {
            index += 1;
        }

        const start = index;

        while (index < value.length && value[index] >= '0' && value[index] <= '9') {
            index += 1;
        }

        if (index === start) {
            return false;
        }
    }

    return index === value.length;
}

function addContentFindings(context: ValidationContext, model: DocumentModel): number {
    const limits = context.limits;
    const found = context.found;
    let nodes = 1;
    let budgetExceeded = false;
    const gridAllowance = limits.maxNodes * 64;
    let gridUsed = 0;

    const gridSpend = (amount: number): boolean => {
        if (amount > gridAllowance - gridUsed) {
            return false;
        }

        gridUsed += amount;

        return true;
    };

    if (model.sections.length === 0) {
        context.add(
            CODE.sectionMissing,
            SEVERITY_ERROR,
            'a v2 document must contain exactly one content representation; sections is empty.',
            'sections',
        );

        return nodes;
    }

    interface WalkEntry {
        block: BlockModel | null;
        item: ListItemModel | null;
        row: TableRowModel | null;
        cell: TableCellModel | null;
        blockDepth: number;
        listDepth: number;
        tableDepth: number;
        path: string;
    }

    for (let sectionIndex = 0; sectionIndex < model.sections.length && !budgetExceeded; sectionIndex += 1) {
        const section = model.sections[sectionIndex];
        nodes += 1;

        if (nodes > limits.maxNodes) {
            budgetExceeded = true;
            break;
        }

        checkNodeId(context, section.id, 'sections[' + sectionIndex + ']');

        if (KNOWN_SECTION_BREAKS.indexOf(section.sectionBreak) < 0) {
            context.add(
                CODE.sectionBreakInvalid,
                SEVERITY_ERROR,
                'section break must be nextPage, continuous, evenPage, oddPage or nextColumn.',
                'sections[' + sectionIndex + '] break',
            );
        }

        const pending: WalkEntry[] = [];

        validateCarriers(context, section.x, section.unknown, 'sections[' + sectionIndex + ']', 'section');

        const seedCount = limits.maxNodes - nodes + 1;

        for (let blockIndex = 0; blockIndex < section.blocks.length && blockIndex < seedCount; blockIndex += 1) {
            const seeded = section.blocks[blockIndex];

            pending.push({
                block: seeded,
                item: null,
                row: null,
                cell: null,
                blockDepth: 1,
                listDepth: seeded.type === 'list' ? 1 : 0,
                tableDepth: seeded.type === 'table' ? 1 : 0,
                path: 'sections[' + sectionIndex + '].blocks[' + blockIndex + ']',
            });
        }

        const visitedBlocks = new Set<BlockModel>();
        const visitedItems = new Set<ListItemModel>();
        const visitedRows = new Set<TableRowModel>();
        const visitedCells = new Set<TableCellModel>();

        // The queue is grown while it is walked, so the room left in the node budget is
        // measured against the entries still unvisited rather than the whole array.
        let pendingIndex = 0;

        const canQueueMore = (): boolean => pending.length - pendingIndex <= limits.maxNodes - nodes;

        const enqueueBlocks = (children: BlockModel[], entry: WalkEntry, at: string): boolean => {
            for (let childIndex = 0; childIndex < children.length; childIndex += 1) {
                if (entry.blockDepth + 1 > limits.maxBlockDepth) {
                    context.add(CODE.limitExceeded, SEVERITY_ERROR, 'the block tree is deeper than the configured depth budget.', at + ' blocks');

                    continue;
                }

                if (pending.length - pendingIndex > limits.maxNodes - nodes) {
                    return true;
                }

                const child = children[childIndex];

                pending.push({
                    block: child,
                    item: null,
                    row: null,
                    cell: null,
                    blockDepth: entry.blockDepth + 1,
                    listDepth: entry.listDepth + (child.type === 'list' ? 1 : 0),
                    tableDepth: entry.tableDepth + (child.type === 'table' ? 1 : 0),
                    path: at + '.blocks[' + childIndex + ']',
                });
            }

            return false;
        };

        for (pendingIndex = 0; pendingIndex < pending.length; pendingIndex += 1) {
            const entry = pending[pendingIndex];
            const path = entry.path;
            nodes += 1;

            if (nodes > limits.maxNodes) {
                budgetExceeded = true;
                break;
            }

            if (entry.block !== null) {
                if (visitedBlocks.has(entry.block)) {
                    context.add(CODE.cycleDetected, SEVERITY_ERROR, 'a block appears twice in the tree; the document is not a tree and is not expanded again.', path);

                    continue;
                }

                visitedBlocks.add(entry.block);

                const block = entry.block;

                if (KNOWN_BLOCK_TYPES.indexOf(block.type) < 0) {
                    if (isExtensionName(block.type)) {
                        context.add(CODE.extensionUnknown, SEVERITY_WARNING, 'an ext:<vendor>.<name> block is preserved; M1 does not render it.', path);
                    } else {
                        context.add(
                            CODE.blockTypeUnknown,
                            SEVERITY_ERROR,
                            'block type is not one M1 implements; toc, frame and contentControl are reserved for later milestones.',
                            path,
                        );
                    }
                }

                checkNodeId(context, block.id, path);

                if (block.styleId !== null) {
                    resolveBlockStyle(context, block, path);
                }

                validateBlockPayload(context, block, path);

                if (block.type === 'list') {
                    if (entry.listDepth > limits.maxListDepth) {
                        context.add(CODE.limitExceeded, SEVERITY_ERROR, 'a list is nested deeper than the configured list-depth budget.', path);

                        continue;
                    }

                    validateListBlock(context, block, path);
                }

                if (block.type === 'table') {
                    if (entry.tableDepth > limits.maxTableDepth) {
                        context.add(CODE.limitExceeded, SEVERITY_ERROR, 'a table is nested deeper than the configured table-depth budget.', path);

                        continue;
                    }

                    validateTableBlock(context, block, path, gridSpend);
                }

                for (let contentIndex = 0; contentIndex < block.content.length; contentIndex += 1) {
                    validateInlineItem(context, block.content[contentIndex], path + ' content[' + contentIndex + ']', limits);
                }

                if (enqueueBlocks(block.blocks, entry, path)) {
                    budgetExceeded = true;
                    break;
                }

                if (block.type === 'list') {
                    for (let itemIndex = 0; itemIndex < block.items.length; itemIndex += 1) {
                        if (!canQueueMore()) {
                            budgetExceeded = true;
                            break;
                        }

                        pending.push({
                            block: null,
                            item: block.items[itemIndex],
                            row: null,
                            cell: null,
                            blockDepth: entry.blockDepth,
                            listDepth: entry.listDepth,
                            tableDepth: entry.tableDepth,
                            path: path + '.items[' + itemIndex + ']',
                        });
                    }
                }

                if (block.type === 'table') {
                    for (let rowIndex = 0; rowIndex < block.rows.length; rowIndex += 1) {
                        if (!canQueueMore()) {
                            budgetExceeded = true;
                            break;
                        }

                        pending.push({
                            block: null,
                            item: null,
                            row: block.rows[rowIndex],
                            cell: null,
                            blockDepth: entry.blockDepth,
                            listDepth: entry.listDepth,
                            tableDepth: entry.tableDepth,
                            path: path + '.rows[' + rowIndex + ']',
                        });
                    }
                }

                continue;
            }

            if (entry.item !== null) {
                if (visitedItems.has(entry.item)) {
                    context.add(CODE.cycleDetected, SEVERITY_ERROR, 'a list item appears twice in the tree; the document is not a tree and is not expanded again.', path);

                    continue;
                }

                visitedItems.add(entry.item);

                checkNodeId(context, entry.item.id, path);
                validateCarriers(context, entry.item.x, entry.item.unknown, path, 'list');

                if (enqueueBlocks(entry.item.blocks, entry, path)) {
                    budgetExceeded = true;
                    break;
                }

                continue;
            }

            if (entry.row !== null) {
                if (visitedRows.has(entry.row)) {
                    context.add(CODE.cycleDetected, SEVERITY_ERROR, 'a table row appears twice in the tree; the document is not a tree and is not expanded again.', path);

                    continue;
                }

                visitedRows.add(entry.row);

                checkNodeId(context, entry.row.id, path);

                for (let cellIndex = 0; cellIndex < entry.row.cells.length; cellIndex += 1) {
                    if (!canQueueMore()) {
                        budgetExceeded = true;
                        break;
                    }

                    pending.push({
                        block: null,
                        item: null,
                        row: null,
                        cell: entry.row.cells[cellIndex],
                        blockDepth: entry.blockDepth,
                        listDepth: entry.listDepth,
                        tableDepth: entry.tableDepth,
                        path: path + '.cells[' + cellIndex + ']',
                    });
                }

                continue;
            }

            if (entry.cell !== null) {
                if (visitedCells.has(entry.cell)) {
                    context.add(CODE.cycleDetected, SEVERITY_ERROR, 'a table cell appears twice in the tree; the document is not a tree and is not expanded again.', path);

                    continue;
                }

                visitedCells.add(entry.cell);

                checkNodeId(context, entry.cell.id, path);

                if (enqueueBlocks(entry.cell.blocks, entry, path)) {
                    budgetExceeded = true;
                    break;
                }
            }
        }
    }

    if (budgetExceeded) {
        context.add(
            CODE.limitExceeded,
            SEVERITY_ERROR,
            'the document exceeds the configured node budget; the walk stopped at node ' + nodes + ' and the rest was not inspected.',
            'sections',
        );
    }

    return nodes;
}

function resolveBlockStyle(context: ValidationContext, block: BlockModel, path: string): void {
    const styleId = block.styleId;

    if (styleId === null) {
        return;
    }

    if (!context.styleIds.has(styleId)) {
        context.add(CODE.danglingReference, SEVERITY_ERROR, 'the styleId ' + boundedKey(styleId) + ' names no style the document declares.', path + ' styleId');

        return;
    }

    let allowed: Set<string>;

    if (block.type === 'table') {
        allowed = context.tableStyleIds;
    } else if (block.type === 'list') {
        allowed = context.listStyleIds;
    } else {
        allowed = context.paragraphStyleIds;
    }

    if (!allowed.has(styleId)) {
        context.add(CODE.styleKindMismatch, SEVERITY_ERROR, 'a block\u0027s styleId must name a style of the kind the block takes.', path + ' styleId');
    }
}

function validateTableBlock(context: ValidationContext, node: BlockModel, path: string, gridSpend: (amount: number) => boolean): void {
    if (node.rows.length === 0) {
        context.add(CODE.blockPayloadInvalid, SEVERITY_ERROR, 'A table block must contain at least one row.', path);
    }

    if (node.tableFormat !== null) {
        tableFormatFindings(context, path, node.tableFormat);
    }

    if (!gridSpend(node.columns.length)) {
        context.add(
            CODE.limitExceeded,
            SEVERITY_ERROR,
            'the table has more declared columns than the configured grid-work allowance permits.',
            path,
        );

        return;
    }

    if (node.columns.length === 0) {
        context.add(CODE.tableColumnsMissing, SEVERITY_ERROR, 'A table must declare at least one column.', path);
    }

    for (let columnIndex = 0; columnIndex < node.columns.length; columnIndex += 1) {
        tableLengthFinding(context, path, 'column width', node.columns[columnIndex].width, true);
    }

    if (node.rows.length > 0) {
        addGridFindings(context, node, path, gridSpend);
    }
}

function addGridFindings(context: ValidationContext, node: BlockModel, path: string, gridSpend: (amount: number) => boolean): void {
    const rows = node.rows;
    const declaredWidth = rows.length >= 0 ? node.columns.length : 0;
    let activeStart: number[] = [];
    let activeEnd: number[] = [];
    let activeEndRow: number[] = [];
    let stopped = false;

    for (let rowIndex = 0; rowIndex < rows.length && !stopped; rowIndex += 1) {
        if (!gridSpend(1)) {
            context.add(
                CODE.limitExceeded,
                SEVERITY_ERROR,
                'the table needs more grid work than the configured allowance; the grid check stopped before row ' + rowIndex + '.',
                path + ' rows',
            );

            stopped = true;
            break;
        }

        const row = rows[rowIndex];
        const rowPath = path + '.rows[' + rowIndex + ']';

        validateCarriers(context, row.x, row.unknown, rowPath, 'row');

        if (!gridSpend(activeStart.length)) {
            context.add(
                CODE.limitExceeded,
                SEVERITY_ERROR,
                'the table needs more grid work than the configured allowance; the grid check stopped in row ' + rowIndex + '.',
                rowPath,
            );

            stopped = true;
            break;
        }

        const liveStart: number[] = [];
        const liveEnd: number[] = [];
        const liveEndRow: number[] = [];

        for (let liveIndex = 0; liveIndex < activeStart.length; liveIndex += 1) {
            if (activeEndRow[liveIndex] >= rowIndex) {
                liveStart.push(activeStart[liveIndex]);
                liveEnd.push(activeEnd[liveIndex]);
                liveEndRow.push(activeEndRow[liveIndex]);
            }
        }

        if (row.height !== null && (!Number.isFinite(row.height.value) || row.height.unit !== 'pt' || row.height.value < 0)) {
            context.add(CODE.tableRowHeightInvalid, SEVERITY_ERROR, 'A row height must be a finite number of points.', rowPath);
        }

        if (row.heightRule.length > 0 && KNOWN_TABLE_HEIGHT_RULES.indexOf(row.heightRule) < 0) {
            context.add(CODE.tableRowHeightRuleInvalid, SEVERITY_ERROR, 'heightRule must be atLeast or exact.', rowPath);
        } else if (row.heightRule.length > 0 && row.height === null) {
            context.add(CODE.tableRowHeightRuleInvalid, SEVERITY_ERROR, 'heightRule has nothing to apply to; a height is required.', rowPath);
        }

        let cursor = 0;
        let intervalIndex = 0;
        const newStart: number[] = [];
        const newEnd: number[] = [];
        const newEndRow: number[] = [];

        for (let cellIndex = 0; cellIndex < row.cells.length && !stopped; cellIndex += 1) {
            if (!gridSpend(1)) {
                context.add(
                    CODE.limitExceeded,
                    SEVERITY_ERROR,
                    'the table needs more grid work than the configured allowance; the grid check stopped in row ' + rowIndex + '.',
                    rowPath,
                );

                stopped = true;
                break;
            }

            const cell = row.cells[cellIndex];
            const cellPath = rowPath + '.cells[' + cellIndex + ']';
            let colSpan = cell.colSpan;
            let rowSpan = cell.rowSpan;

            if (colSpan < 1) {
                context.add(CODE.spanInvalid, SEVERITY_ERROR, 'colSpan must be at least 1.', cellPath);
                colSpan = 1;
            }

            if (rowSpan < 1) {
                context.add(CODE.spanInvalid, SEVERITY_ERROR, 'rowSpan must be at least 1.', cellPath);
                rowSpan = 1;
            }

            validateCarriers(context, cell.x, cell.unknown, cellPath, 'cell');

            if (cell.vAlign.length > 0 && KNOWN_CELL_ALIGNMENTS.indexOf(cell.vAlign) < 0) {
                context.add(CODE.tableCellAlignInvalid, SEVERITY_ERROR, 'vAlign must be top, middle or bottom.', cellPath);
            }

            if (cell.direction.length > 0 && KNOWN_DIRECTIONS.indexOf(cell.direction) < 0) {
                context.add(CODE.tableDirectionInvalid, SEVERITY_ERROR, 'A cell direction must be ltr or rtl.', cellPath);
            }

            tableLengthFinding(context, cellPath, 'cell width', cell.width, true);

            if (cell.background !== null && !isColorWellFormed(cell.background)) {
                context.add(CODE.colorInvalid, SEVERITY_ERROR, 'A cell background must be a well-formed colour value.', cellPath);
            }

            if (cell.padding !== null) {
                paddingFindings(context, cellPath, cell.padding, 'cell padding');
            }

            if (cell.borders !== null) {
                cellBorderFindings(context, cellPath, cell.borders);
            }

            if (!gridSpend(cell.blocks.length)) {
                context.add(
                    CODE.limitExceeded,
                    SEVERITY_ERROR,
                    'the table needs more grid work than the configured allowance; the grid check stopped in row ' + rowIndex + '.',
                    cellPath,
                );

                stopped = true;
                break;
            }

            let hasParagraph = false;

            for (const child of cell.blocks) {
                if (child.type === 'paragraph') {
                    hasParagraph = true;
                    break;
                }
            }

            if (!hasParagraph) {
                context.add(CODE.tableCellContentInvalid, SEVERITY_ERROR, 'A table cell must contain at least one paragraph among its direct blocks.', cellPath);
            }

            while (intervalIndex < liveStart.length && liveStart[intervalIndex] <= cursor) {
                if (!gridSpend(1)) {
                    context.add(
                        CODE.limitExceeded,
                        SEVERITY_ERROR,
                        'the table needs more grid work than the configured allowance; the grid check stopped in row ' + rowIndex + '.',
                        rowPath,
                    );

                    stopped = true;
                    break;
                }

                if (liveEnd[intervalIndex] > cursor) {
                    cursor = liveEnd[intervalIndex];
                }

                intervalIndex += 1;
            }

            if (stopped) {
                break;
            }

            const spanEnd = cursor + colSpan;

            if (intervalIndex < liveStart.length && liveStart[intervalIndex] < spanEnd) {
                context.add(CODE.tableSpanOverlap, SEVERITY_ERROR, 'A cell span covers a grid position another cell already owns.', cellPath);
            }

            if (declaredWidth > 0 && spanEnd > declaredWidth) {
                context.add(CODE.tableSpanBeyondGrid, SEVERITY_ERROR, 'A cell span reaches past the declared number of columns.', cellPath);
            }

            if (rowIndex + rowSpan > rows.length) {
                context.add(CODE.tableSpanBeyondRows, SEVERITY_ERROR, 'A cell rowSpan reaches past the last row.', cellPath);
            }

            newStart.push(cursor);
            newEnd.push(spanEnd);
            newEndRow.push(rowIndex + rowSpan - 1);

            cursor = spanEnd;
        }

        if (!stopped && !gridSpend(liveStart.length - intervalIndex)) {
            context.add(
                CODE.limitExceeded,
                SEVERITY_ERROR,
                'the table needs more grid work than the configured allowance; the grid check stopped in row ' + rowIndex + '.',
                rowPath,
            );

            stopped = true;
        }

        if (stopped) {
            continue;
        }

        while (intervalIndex < liveStart.length) {
            if (liveEnd[intervalIndex] > cursor) {
                cursor = liveEnd[intervalIndex];
            }

            intervalIndex += 1;
        }

        if (!gridSpend(liveStart.length + newStart.length)) {
            context.add(
                CODE.limitExceeded,
                SEVERITY_ERROR,
                'the table needs more grid work than the configured allowance; the grid check stopped in row ' + rowIndex + '.',
                rowPath,
            );

            stopped = true;
            continue;
        }

        const mergedStart: number[] = [];
        const mergedEnd: number[] = [];
        const mergedEndRow: number[] = [];
        let leftIndex = 0;
        let rightIndex = 0;

        while (leftIndex < liveStart.length || rightIndex < newStart.length) {
            if (rightIndex >= newStart.length || (leftIndex < liveStart.length && liveStart[leftIndex] < newStart[rightIndex])) {
                mergedStart.push(liveStart[leftIndex]);
                mergedEnd.push(liveEnd[leftIndex]);
                mergedEndRow.push(liveEndRow[leftIndex]);
                leftIndex += 1;
            } else {
                mergedStart.push(newStart[rightIndex]);
                mergedEnd.push(newEnd[rightIndex]);
                mergedEndRow.push(newEndRow[rightIndex]);
                rightIndex += 1;
            }
        }

        activeStart = mergedStart;
        activeEnd = mergedEnd;
        activeEndRow = mergedEndRow;
    }
}
