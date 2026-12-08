// WE-M1.2 (R1-F01): the canonical model boundary gate.
//
// A model can reach the engine through an untyped host boundary, so the declared TypeScript
// types are a compile-time guard only. This pass is the entry gate every public model operation
// runs before it dereferences anything: it walks the supported canonical model against a table
// written from the contract's own shape, charges every fault directly to a bounded collector,
// and refuses the model rather than walking a value it cannot walk. Nothing here normalises:
// a model that fails is refused, never repaired, and no unexpected TypeError or RangeError can
// escape it because every property read goes through a descriptor rather than an invocation.
//
// The codes are the existing validation vocabulary (validator.ts CODE.envelopeUnsupported,
// CODE.cycleDetected and CODE.limitExceeded); the gate introduces no new diagnostic codes.

import { SEVERITY_ERROR, boundedKey } from '../validation/diagnostics';
import { ModelLimits } from '../validation/limits';

export const SHAPE_FAULT_CODE = 'validation.envelopeUnsupported';
export const SHAPE_CYCLE_CODE = 'validation.cycleDetected';
export const SHAPE_LIMIT_CODE = 'validation.limit-exceeded';

// ---------------------------------------------------------------------------
// The contract's own shape, written once. Each entry is 'name:code', where a bare code is a
// primitive and a letter followed by a kind name is a container of that kind:
//   s string            S string|null          n finite number      N number|null
//   b boolean           B boolean|null         sa string[]
//   sdjson 'djson'     ntwo 2                 sflow 'flow'
//   aKind  required array of Kind             oKind  Kind|null object
//   OKind  required object of Kind            mKind Map<string,Kind>
//   MKind  Map<string,Kind>|null              ob  Map<string,DomValue>|null
//   xm     Map<string,ExtensionPayload>|null  dv  DomValue|null
// Anything the table does not name is refused, which is what keeps a model object from
// carrying content the writer would silently drop.

const SHAPE_SOURCE: Record<string, string> = {
    Document:
        'schema:sdjson version:ntwo minor:n layout:sflow features:sa meta:OMeta settings:oSettings ' +
        'styles:oStylesCatalog numbering:MNumberingDefinition numberingInstances:MNumberingInstance ' +
        'resources:MResourceDescriptor sections:aSection x:xm unknown:ob',
    Meta:
        'title:s subject:s description:s category:s language:s created:s modified:s lastModifiedBy:s ' +
        'keywords:sa authors:sa revision:n custom:aMetaEntry',
    MetaEntry: 'name:s kind:s value:s',
    Settings:
        'defaultLanguage:s direction:s defaultTabStop:oLengthValue trackRevisions:b evenAndOddHeaders:b ' +
        'mirrorMargins:b extensions:aExtensionDeclaration x:xm unknown:ob',
    ExtensionDeclaration: 'name:s schema:s version:s',
    StyleDefaults: 'format:oParagraphFormat marks:aMark unknown:ob',
    StylesCatalog: 'defaults:oStyleDefaults items:mStyle',
    Style:
        'type:s name:s builtin:s basedOn:S next:S link:S hidden:b quick:b priority:n marks:aMark ' +
        'format:oParagraphFormat tableFormat:oTableFormat listFormat:oListFormat conditions:oStyleConditions ' +
        'x:xm unknown:ob',
    StyleConditions:
        'firstRow:oStyleCondition lastRow:oStyleCondition firstCol:oStyleCondition lastCol:oStyleCondition ' +
        'bandedRows:oStyleCondition bandedCols:oStyleCondition topLeft:oStyleCondition topRight:oStyleCondition ' +
        'bottomLeft:oStyleCondition bottomRight:oStyleCondition',
    StyleCondition: 'marks:aMark format:oParagraphFormat background:oColorValue borders:oTableBorders unknown:ob',
    NumberingDefinition: 'multiLevel:b levels:aNumberingLevel x:xm unknown:ob',
    NumberingLevel:
        'level:n format:s text:s start:N suffix:s restartAfter:N indent:oParagraphIndent marks:aMark x:xm unknown:ob',
    NumberingInstance: 'numberingId:S x:xm unknown:ob',
    ResourceDescriptor: 'kind:s image:oImageResource font:oFontResource file:oFileResource source:oResourceSource x:xm unknown:ob',
    ImageResource: 'mediaType:s width:N height:N dpi:N sha256:s bytes:S unknown:ob',
    FontResource: 'mediaType:s family:s postscriptName:s embedded:b subset:b format:s toUnicode:b substitute:s unknown:ob',
    FileResource: 'mediaType:s name:s unknown:ob',
    ResourceSource: 'kind:s data:s href:s storageId:s path:s unknown:ob',
    Section: 'id:s sectionBreak:s blocks:aBlock x:xm unknown:ob',
    Block:
        'id:s type:s styleId:S kind:s name:s hidden:b protected:b description:s fallback:s level:n ' +
        'quoteStyle:s quoteCitation:s codeLanguage:s showLineNumbers:b wrap:b ordered:b numberingId:S ' +
        'numberingInstanceId:S start:N restart:b content:aInlineItem items:aListItem columns:aTableColumn ' +
        'rows:aTableRow blocks:aBlock format:oParagraphFormat tableFormat:oTableFormat listFormat:oListFormat ' +
        'layout:oBlockLayout image:oImagePlacement x:xm unknown:ob',
    InlineItem: 'type:s text:s kind:s clear:s noteId:s description:s marks:aMark image:oImagePlacement x:xm unknown:ob',
    Mark: 'type:s style:s double:b href:s title:s target:s value:oColorValue styleId:S description:s x:xm unknown:ob',
    ListItem: 'id:s blocks:aBlock checked:B x:xm unknown:ob',
    TableRow: 'id:s header:b height:oLengthValue heightRule:s cantSplit:b cells:aTableCell x:xm unknown:ob',
    TableColumn: 'width:oLengthValue',
    TableCell:
        'id:s blocks:aBlock colSpan:n rowSpan:n header:b background:oColorValue vAlign:s borders:oTableBorders ' +
        'padding:oTablePadding width:oLengthValue direction:s noWrap:b x:xm unknown:ob',
    ParagraphFormat:
        'align:s indent:oParagraphIndent spacing:oParagraphSpacing keepNext:B keepLines:B pageBreakBefore:B ' +
        'outlineLevel:n direction:s numbering:oStyleNumbering',
    ParagraphIndent: 'left:oLengthValue right:oLengthValue firstLine:oLengthValue hanging:oLengthValue',
    ParagraphSpacing: 'before:oLengthValue after:oLengthValue line:N lineRule:s beforeAuto:B afterAuto:B',
    StyleNumbering: 'numberingId:s level:n',
    TableFormat: 'cellPadding:oTablePadding borders:oTableBorders cellSpacing:oLengthValue look:oTableLook direction:s tableLayout:s',
    TablePadding: 'all:oLengthValue top:oLengthValue right:oLengthValue bottom:oLengthValue left:oLengthValue',
    TableBorders:
        'top:oTableBorder right:oTableBorder bottom:oTableBorder left:oTableBorder insideH:oTableBorder ' +
        'insideV:oTableBorder all:oTableBorder',
    TableBorder: 'style:s width:oLengthValue color:oColorValue',
    TableLook:
        'firstRow:B lastRow:B firstColumn:B lastColumn:B bandedRows:B bandedColumns:B topLeft:B topRight:B ' +
        'bottomLeft:B bottomRight:B',
    ListFormat: 'numberFormat:s',
    BlockLayout: 'width:oLengthValue height:oLengthValue align:s margin:oLengthValue display:s',
    ImagePlacement:
        'resourceId:s alt:s title:s decorative:b behindText:b flip:s wrap:s rotation:n size:oImageSize ' +
        'crop:oImageCrop anchor:oImageAnchor border:oTableBorder href:s unknown:ob',
    ImageSize: 'width:oLengthValue height:oLengthValue',
    ImageCrop: 'left:oLengthValue top:oLengthValue right:oLengthValue bottom:oLengthValue',
    ImageAnchor: 'to:s hAlign:s vAlign:s x:oLengthValue y:oLengthValue',
    LengthValue: 'unit:u value:n',
    ColorValue: 'kind:s hex:s theme:s tint:n',
    ExtensionPayload: 'xml:s json:dv resourceId:s modelHash:s unknown:ob',
};

// The unit of an approved length is one of two names the contract fixes; it is the only
// enumerated string in the model, so it gets its own code rather than a free string.
const PRIMITIVE_CODES = ['s', 'S', 'n', 'N', 'b', 'B', 'sa', 'sdjson', 'ntwo', 'sflow', 'ob', 'xm', 'dv', 'u'];

export const SHAPE_ENTRIES: Record<string, [string, string, string][]> = {};
export const SHAPE_NAMES: Record<string, Set<string>> = {};

for (const kindName in SHAPE_SOURCE) {
    const entries: [string, string, string][] = [];
    const names = new Set<string>();
    const tokens = SHAPE_SOURCE[kindName].split(' ');

    for (let index = 0; index < tokens.length; index += 1) {
        const token = tokens[index];
        const split = token.indexOf(':');
        const name = token.slice(0, split);
        const code = token.slice(split + 1);
        names.add(name);

        if (PRIMITIVE_CODES.indexOf(code) >= 0) {
            entries.push([name, code, '']);
        } else {
            entries.push([name, code.slice(0, 1), code.slice(1)]);
        }
    }

    SHAPE_ENTRIES[kindName] = entries;
    SHAPE_NAMES[kindName] = names;
}

// The six DOM value shapes the lossless boundary carries, and the property names each one
// owns. A preserved payload that carries more than these is not a DOM value.
const DOM_VALUE_KINDS = ['object', 'array', 'string', 'number', 'boolean', 'null'];

const DOM_VALUE_NAMES: Record<string, string[]> = {
    object: ['kind', 'members'],
    array: ['kind', 'items'],
    string: ['kind', 'value'],
    number: ['kind', 'lexeme'],
    boolean: ['kind', 'value'],
    null: ['kind'],
};

// A model object is only walkable when it is a plain data object. Class instances, dates,
// regular expressions, functions and symbols all have a different prototype, and a value
// built with Object.prototype deliberately detached is refused as well.
export function isPlainModelObject(value: unknown): boolean {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
        return false;
    }

    const candidate = value as { prototype?: unknown };
    const prototype = candidate.prototype;

    return prototype === undefined || prototype === Object.prototype || prototype === null;
}

// ---------------------------------------------------------------------------
// The gate.

export interface ShapeFaultSink {
    add(code: string, severity: string, message: string, path: string | null): void;
}

// Structural depth is bounded by the approved nesting budgets with room for the containers
// that sit between two blocks; a model that nests past that is malformed, not deep.
const MODEL_DEPTH_FACTOR = 4;
const PAYLOAD_DEPTH_BOUND = 256;

/**
 * WE-M1.4.3-R1 (CP03): what the gate actually counted. `modelNodes` is the canonical model-node allowance
 * domain - every node the gate charges against `limits.maxNodes` through the model counter, which is a strict
 * superset of the structural walk's count because it also charges the document's `meta`, `settings` and
 * `styles` records, paragraph format and block layout records and their nested value records, and registry
 * entries. `payloadNodes` is the separate counter the gate keeps for preserved DOM and extension payloads, which
 * is charged against the same `limits.maxNodes`. The structural mutation preflight needs both, so the gate
 * reports them instead of only a boolean, and the counting traversal is shared rather than restated.
 */
export interface ShapeTally {
    modelNodes: number;
    payloadNodes: number;
    /**
     * WE-M1.4.6 (CP0-A): true when the model-node traversal stopped before it had visited the whole model, so
     * `modelNodes` is a lower bound rather than the model's count. A counter that stops at its own allowance cannot
     * tell "exactly at the allowance" from "over the allowance"; this flag is what keeps those two apart.
     */
    modelCountIncomplete: boolean;
    /** WE-M1.4.6 (CP0-A): the same signal for the preserved payload counter. */
    payloadCountIncomplete: boolean;
}

/** The tally a gate run produced, alongside whether the model was accepted. */
interface ShapeGateResult extends ShapeTally {
    accepted: boolean;
}

/**
 * The gate itself, parameterized by the kind the root value is read as. `checkModelShape` is the public entry
 * and always reads the root as a `Document`; `countShapeNodes` below runs this same traversal over a subtree
 * root. Nothing about the traversal's decisions changes between the two entry points.
 */
function runShapeGate(model: unknown, rootKind: string, sink: ShapeFaultSink, limits: ModelLimits): ShapeGateResult {
    let faults = 0;
    let modelNodes = 0;
    let payloadNodes = 0;
    let limitReported = false;
    let modelCountIncomplete = false;
    let payloadCountIncomplete = false;
    const depthBound = (limits.maxBlockDepth + limits.maxListDepth + limits.maxTableDepth) * MODEL_DEPTH_FACTOR + 16;

    const fault = (path: string, expected: string): void => {
        faults += 1;
        sink.add(
            SHAPE_FAULT_CODE,
            SEVERITY_ERROR,
            path + ' must be ' + expected + '; a model whose shape the validator cannot walk is refused rather than walked.',
            path,
        );
    };

    const limitFault = (path: string, why: string, side: 'model' | 'payload'): void => {
        // WE-M1.4.6 (CP0-A): every limit fault is a truncation, so the counter on the faulting side stopped early
        // and its tally is only a lower bound. The flag is set before the report latch, because a truncation on the
        // other side still has to be visible even when its finding was the one already reported.
        if (side === 'model') {
            modelCountIncomplete = true;
        } else {
            payloadCountIncomplete = true;
        }

        if (limitReported) {
            return;
        }

        limitReported = true;
        faults += 1;
        sink.add(SHAPE_LIMIT_CODE, SEVERITY_ERROR, why, path);
    };

    type WorkItem = {
        value: unknown;
        kind: string;
        path: string;
        depth: number;
        close?: boolean;
    };

    const stack: WorkItem[] = [{ value: model, kind: rootKind, path: '', depth: 0, close: false }];

    // The objects on the current root-to-node path. A value that is its own ancestor is a cyclic
    // object graph, which the contract does not permit; content that merely appears twice in
    // different places is shared, not cyclic, and stays legal.
    const ancestors = new Set<unknown>();

    while (stack.length > 0) {
        const item = stack.pop();

        if (item === undefined) {
            break;
        }

        const path = item.path;

        if (item.close) {
            ancestors.delete(item.value);
            continue;
        }

        if (item.kind === 'Dom') {
            if (payloadNodes >= limits.maxNodes || item.depth > PAYLOAD_DEPTH_BOUND) {
                limitFault(path, 'a preserved payload is larger or deeper than the configured allowance permits; the shape gate stopped at ' + path + '.', 'payload');
                continue;
            }

            payloadNodes += 1;

            if (typeof item.value === 'object' && item.value !== null) {
                if (ancestors.has(item.value)) {
                    faults += 1;
                    sink.add(
                        SHAPE_CYCLE_CODE,
                        SEVERITY_ERROR,
                        path + ' is its own ancestor; a cyclic preserved payload is not a canonical value, so the model is refused rather than walked.',
                        path,
                    );
                    continue;
                }

                ancestors.add(item.value);
                stack.push({ value: item.value, kind: 'Dom', path: path, depth: item.depth, close: true });
            }

            checkDomValue(item.value, path, item.depth);
            continue;
        }

        if (modelNodes >= limits.maxNodes) {
            limitFault(path, 'the model exceeds the configured node budget; the shape gate stopped at ' + path + '.', 'model');
            continue;
        }

        modelNodes += 1;

        if (item.depth > depthBound) {
            limitFault(path, 'the model nests deeper than the configured depth budgets allow; the shape gate stopped at ' + path + '.', 'model');
            continue;
        }

        if (ancestors.has(item.value)) {
            faults += 1;
            sink.add(
                SHAPE_CYCLE_CODE,
                SEVERITY_ERROR,
                path + ' is its own ancestor; a cyclic object graph is not a canonical model, so the model is refused rather than walked.',
                path,
            );
            continue;
        }

        if (!isPlainModelObject(item.value)) {
            fault(path.length === 0 ? 'the document root' : path, 'an object carrying the canonical fields of ' + item.kind);
            continue;
        }

        ancestors.add(item.value);
        stack.push({ value: item.value, kind: item.kind, path: path, depth: item.depth, close: true });

        const entries = SHAPE_ENTRIES[item.kind] ?? [];
        const modelled = SHAPE_NAMES[item.kind] ?? new Set<string>();

        if (entries.length === 0) {
            fault(path.length === 0 ? 'the document root' : path, 'a shape the engine does not define; the gate table has no entry for ' + item.kind);
            continue;
        }

        const own = Object.keys(item.value as Record<string, unknown>);

        for (let index = 0; index < own.length; index += 1) {
            if (!modelled.has(own[index])) {
                fault(path.length === 0 ? own[index] : path + '.' + own[index], 'a property the canonical model does not define');
            }
        }

        const allowance = limits.maxNodes - modelNodes;

        for (let index = 0; index < entries.length; index += 1) {
            const name = entries[index][0];
            const base = entries[index][1];
            const childKind = entries[index][2];
            const at = path.length === 0 ? name : path + '.' + name;
            const descriptor = Object.getOwnPropertyDescriptor(item.value as Record<string, unknown>, name);

            if (descriptor === undefined) {
                fault(at, 'a value; the canonical model always carries it');
                continue;
            }

            if (descriptor.get !== undefined || descriptor.set !== undefined) {
                faults += 1;
                sink.add(
                    SHAPE_FAULT_CODE,
                    SEVERITY_ERROR,
                    at + ' is an accessor property; a canonical model carries data properties only, so the model is refused rather than evaluated.',
                    at,
                );
                continue;
            }

            const value = descriptor.value;

            if (base === 's') {
                if (typeof value !== 'string') {
                    fault(at, 'a string');
                }

                continue;
            }

            if (base === 'S') {
                if (value !== null && typeof value !== 'string') {
                    fault(at, 'a string or an explicit null');
                }

                continue;
            }

            if (base === 'n') {
                if (typeof value !== 'number' || !Number.isFinite(value)) {
                    fault(at, 'a finite number');
                }

                continue;
            }

            if (base === 'N') {
                if (value !== null && (typeof value !== 'number' || !Number.isFinite(value))) {
                    fault(at, 'a finite number or an explicit null');
                }

                continue;
            }

            if (base === 'b') {
                if (typeof value !== 'boolean') {
                    fault(at, 'a boolean');
                }

                continue;
            }

            if (base === 'B') {
                if (value !== null && typeof value !== 'boolean') {
                    fault(at, 'a boolean or an explicit null');
                }

                continue;
            }

            if (base === 'sa') {
                if (!Array.isArray(value)) {
                    fault(at, 'an array of strings');
                    continue;
                }

                const count = value.length <= allowance ? value.length : allowance;

                if (value.length > allowance) {
                    limitFault(at, 'an array is longer than the remaining node budget; the shape gate stopped at ' + at + '.', 'model');
                }

                for (let element = 0; element < count; element += 1) {
                    if (typeof value[element] !== 'string') {
                        fault(at + '[' + element + ']', 'a string');
                    }
                }

                continue;
            }

            if (base === 'u') {
                if (value !== 'pt' && value !== 'percent') {
                    fault(at, "the unit 'pt' or 'percent'");
                }

                continue;
            }

            if (base === 'sdjson') {
                if (value !== 'djson') {
                    fault(at, "the canonical schema name 'djson'");
                }

                continue;
            }

            if (base === 'ntwo') {
                if (value !== 2) {
                    fault(at, 'the canonical major version 2');
                }

                continue;
            }

            if (base === 'sflow') {
                if (value !== 'flow') {
                    fault(at, "the canonical layout mode 'flow'");
                }

                continue;
            }

            if (base === 'a') {
                if (!Array.isArray(value)) {
                    fault(at, 'an array');
                    continue;
                }

                const count = value.length <= allowance ? value.length : allowance;

                if (value.length > allowance) {
                    limitFault(at, 'an array is longer than the remaining node budget; the shape gate stopped at ' + at + '.', 'model');
                }

                for (let element = 0; element < count; element += 1) {
                    stack.push({ value: value[element], kind: childKind, path: at + '[' + element + ']', depth: item.depth + 1 });
                }

                continue;
            }

            if (base === 'm' || base === 'M') {
                if (value === null) {
                    if (base === 'm') {
                        fault(at, 'a Map keyed by registry key');
                    }

                    continue;
                }

                if (!(value instanceof Map)) {
                    fault(at, 'a Map keyed by registry key');
                    continue;
                }

                if (value.size > allowance) {
                    limitFault(at, 'a registry holds more entries than the remaining node budget; the shape gate stopped at ' + at + '.', 'model');
                }

                let taken = 0;

                for (const entry of value.entries()) {
                    if (taken >= allowance) {
                        break;
                    }

                    taken += 1;

                    if (typeof entry[0] !== 'string') {
                        fault(at, 'a Map whose keys are strings');
                        continue;
                    }

                    stack.push({ value: entry[1], kind: childKind, path: at + '.' + boundedKey(entry[0]), depth: item.depth + 1 });
                }

                continue;
            }

            if (base === 'O') {
                if (value === null) {
                    fault(at, 'an object');
                    continue;
                }

                stack.push({ value, kind: childKind, path: at, depth: item.depth + 1 });
                continue;
            }

            if (base === 'o') {
                if (value === null) {
                    continue;
                }

                stack.push({ value, kind: childKind, path: at, depth: item.depth + 1 });
                continue;
            }

            if (base === 'ob') {
                if (value === null) {
                    continue;
                }

                if (!(value instanceof Map)) {
                    fault(at, 'null or a Map of preserved unknown properties');
                    continue;
                }

                if (value.size > allowance) {
                    limitFault(at, 'a preserved bag holds more entries than the remaining node budget; the shape gate stopped at ' + at + '.', 'payload');
                }

                let taken = 0;

                for (const entry of value.entries()) {
                    if (taken >= allowance) {
                        break;
                    }

                    taken += 1;

                    if (typeof entry[0] !== 'string') {
                        fault(at, 'a Map whose keys are property names');
                        continue;
                    }

                    stack.push({ value: entry[1], kind: 'Dom', path: at + '.' + boundedKey(entry[0]), depth: item.depth + 1 });
                }

                continue;
            }

            if (base === 'xm') {
                if (value === null) {
                    continue;
                }

                if (!(value instanceof Map)) {
                    fault(at, 'null or a Map of extension carriers');
                    continue;
                }

                if (value.size > allowance) {
                    limitFault(at, 'more extension carriers are held than the remaining node budget; the shape gate stopped at ' + at + '.', 'model');
                }

                let taken = 0;

                for (const entry of value.entries()) {
                    if (taken >= allowance) {
                        break;
                    }

                    taken += 1;

                    if (typeof entry[0] !== 'string') {
                        fault(at, 'a Map whose keys are extension names');
                        continue;
                    }

                    stack.push({ value: entry[1], kind: 'ExtensionPayload', path: at + '.' + boundedKey(entry[0]), depth: item.depth + 1 });
                }

                continue;
            }

            // base === 'dv'
            if (value === null) {
                continue;
            }

            stack.push({ value, kind: 'Dom', path: at, depth: item.depth + 1 });
        }
    }

    function checkDomValue(value: unknown, path: string, depth: number): void {
        if (value === null) {
            return;
        }

        const typeofValue = typeof value;

        if (typeofValue === 'string' || typeofValue === 'boolean') {
            return;
        }

        if (typeofValue === 'number') {
            if (!Number.isFinite(value)) {
                fault(path, 'a finite JSON number');
            }

            return;
        }

        if (typeofValue !== 'object' || Array.isArray(value) || !isPlainModelObject(value)) {
            fault(path, 'one of the six DOM value shapes');
            return;
        }

        const kindDescriptor = Object.getOwnPropertyDescriptor(value as Record<string, unknown>, 'kind');

        if (kindDescriptor === undefined || typeof kindDescriptor.value !== 'string' || DOM_VALUE_KINDS.indexOf(kindDescriptor.value) < 0) {
            fault(path, 'an object carrying one of the six DOM value kinds');
            return;
        }

        const kind = kindDescriptor.value;
        const expectedNames = DOM_VALUE_NAMES[kind];
        const own = Object.keys(value as Record<string, unknown>);

        for (let index = 0; index < own.length; index += 1) {
            if (expectedNames.indexOf(own[index]) < 0) {
                fault(path + '.' + own[index], 'a property the DOM value does not define');
            }
        }

        if (kind === 'object') {
            const members = Object.getOwnPropertyDescriptor(value as Record<string, unknown>, 'members');

            if (members === undefined || !(members.value instanceof Map)) {
                fault(path + '.members', 'a Map of member names to DOM values');
                return;
            }

            let taken = 0;

            for (const entry of members.value.entries()) {
                if (taken >= limits.maxNodes) {
                    limitFault(path + '.members', 'a preserved object holds more members than the allowance permits; the shape gate stopped at ' + path + '.', 'payload');
                    break;
                }

                taken += 1;

                if (typeof entry[0] !== 'string' || entry[0].length === 0) {
                    fault(path + '.members', 'a Map whose keys are nonempty member names');
                    continue;
                }

                stack.push({ value: entry[1], kind: 'Dom', path: path + '.' + boundedKey(entry[0]), depth: depth + 1 });
            }

            return;
        }

        if (kind === 'array') {
            const items = Object.getOwnPropertyDescriptor(value as Record<string, unknown>, 'items');

            if (items === undefined || !Array.isArray(items.value)) {
                fault(path + '.items', 'an array of DOM values');
                return;
            }

            const count = items.value.length <= limits.maxNodes ? items.value.length : limits.maxNodes;

            if (items.value.length > limits.maxNodes) {
                limitFault(path + '.items', 'a preserved array holds more items than the allowance permits; the shape gate stopped at ' + path + '.', 'payload');
            }

            for (let element = 0; element < count; element += 1) {
                stack.push({ value: items.value[element], kind: 'Dom', path: path + '[' + element + ']', depth: depth + 1 });
            }

            return;
        }

        if (kind === 'string' || kind === 'boolean') {
            const inner = Object.getOwnPropertyDescriptor(value as Record<string, unknown>, 'value');

            if (inner === undefined || typeof inner.value !== (kind === 'string' ? 'string' : 'boolean')) {
                fault(path + '.value', 'the value the DOM kind names');
            }

            return;
        }

        if (kind === 'number') {
            const lexeme = Object.getOwnPropertyDescriptor(value as Record<string, unknown>, 'lexeme');

            if (lexeme === undefined || typeof lexeme.value !== 'string' || lexeme.value.length === 0) {
                fault(path + '.lexeme', 'the authored numeric lexeme as a nonempty string');
            }
        }
    }

    return { accepted: faults === 0, modelNodes, payloadNodes, modelCountIncomplete, payloadCountIncomplete };
}

export function checkModelShape(model: unknown, sink: ShapeFaultSink, limits: ModelLimits): boolean {
    return runShapeGate(model, 'Document', sink, limits).accepted;
}

/** A sink that discards findings, used when only the gate's tally is wanted. */
const SILENT_SHAPE_SINK: ShapeFaultSink = {
    add(): void {
        // Counting only: a value handed to countShapeNodes has already been gate-checked, so any finding
        // here would be a duplicate of one the caller already reported.
    },
};

/**
 * WE-M1.4.3-R1 (CP03): count the nodes the canonical gate would charge for one value, using the accepted
 * traversal rather than a second definition of what a model node is. The sink is silent because a value this
 * helper is handed has already been through the gate, so only the tally is wanted; the counting rules, the
 * depth bound and the payload counter are the gate's own. `kind` names the gate-table entry the root is read
 * as, which lets a caller count a `ParagraphFormat` or `BlockLayout` subtree the same way the whole-document
 * walk counts it.
 *
 * WE-M1.4.6 (CP0-A): the count is bounded, and a bounded count is reported rather than hidden. When a counter
 * stops early the matching `modelCountIncomplete` / `payloadCountIncomplete` flag is set, so a caller can tell a
 * figure that stopped at the counting allowance from the figure the model actually has. A caller that only compares
 * the figure against its own allowance cannot make that distinction, and must not.
 */
export function countShapeNodes(value: unknown, kind: string, limits: ModelLimits): ShapeTally {
    const tally = runShapeGate(value, kind, SILENT_SHAPE_SINK, limits);

    return {
        modelNodes: tally.modelNodes,
        payloadNodes: tally.payloadNodes,
        modelCountIncomplete: tally.modelCountIncomplete,
        payloadCountIncomplete: tally.payloadCountIncomplete,
    };
}
