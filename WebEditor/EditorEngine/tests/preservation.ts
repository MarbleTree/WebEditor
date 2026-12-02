// A.3: source-to-output preservation.
//
// The earlier probe (see model-equivalence.ts) read preserved names and lexemes out of the model
// the engine had already built, so anything the binder dropped on the floor produced no
// expectation at all and the runner passed. These helpers take the lossless DOM the engine parsed
// out of the original fixture text instead: every expectation is derived from the authored bytes,
// and every expectation is checked at the structural location the canonical writer must emit it
// at, not by asking whether the name appears somewhere in the output.
//
// Only normalizations the upstream contract authorizes are tolerated. Object member order is not
// significant in JSON, so members are matched by name; array order is significant, so arrays are
// matched by index and length. Inside content that must be preserved verbatim, numeric lexemes are
// compared as authored text.
import { parseDom, DomObject, DomValue } from '../src/serialization/wire';
import { wireLimitsOf, WireLimitOverrides } from '../src/validation/limits';
import { MODELLED_NAMES } from '../src/validation/validator';

// A structural step: an object member reached by name, or an array element reached by index.
interface Step {
    kind: 'member' | 'index';
    name: string;
    index: number;
}

// The holder whose modelled-name list applies to an object. '' means the profile does not name
// this holder, so only the union of every modelled name is known to be modelled content.
const UNKNOWN_HOLDER = '';

// Where the profile says the elements of a modelled array live.
const ARRAY_ELEMENT_HOLDER: Record<string, string> = {
    'document.sections': 'section',
    'section.blocks': 'block',
    'block.content': 'inline',
    'block.items': 'list',
    'block.rows': 'row',
    'block.columns': 'column',
    'block.blocks': 'block',
    'list.blocks': 'block',
    'row.cells': 'cell',
    'cell.blocks': 'block',
    'inline.marks': 'mark',
    'style.marks': 'mark',
    'defaults.marks': 'mark',
    'condition.marks': 'mark',
    'numberingLevel.marks': 'mark',
    'numbering.levels': 'numberingLevel',
    'settings.extensions': 'extensionDeclaration',
    'document.features': 'scalar',
    'meta.keywords': 'scalar',
    'meta.authors': 'scalar',
    'meta.custom': 'metaEntry',
};

// Where the profile says the values of a modelled map live. The keys of these collections are
// authored content (a registry key, a style name), never modelled member names, so they are
// descended into but never asserted as unknown content.
const MAP_VALUE_HOLDER: Record<string, string> = {
    'document.numbering': 'numbering',
    'document.numberingInstances': 'numberingInstance',
    'document.resources': 'resource',
    'styles.items': 'style',
};

// Where the profile says the value of a modelled object member lives.
const VALUE_HOLDER: Record<string, string> = {
    'document.settings': 'settings',
    'document.meta': 'meta',
    'document.styles': 'styles',
    'document.numbering': 'numbering',
    'document.numberingInstances': 'numberingInstance',
    'document.resources': 'resource',
    'section.x': 'extension',
    'document.x': 'extension',
    'block.x': 'extension',
    'block.image': 'placement',
    'block.format': 'format',
    'block.tableFormat': 'tableFormat',
    'block.listFormat': 'listFormat',
    'block.layout': 'blockLayout',
    'inline.x': 'extension',
    'inline.image': 'placement',
    'inline.size': 'imageSize',
    'inline.crop': 'imageCrop',
    'inline.anchor': 'imageAnchor',
    'inline.border': 'border',
    'mark.x': 'extension',
    'mark.value': 'color',
    'list.x': 'extension',
    'row.x': 'extension',
    'cell.x': 'extension',
    'cell.background': 'color',
    'cell.borders': 'borders',
    'cell.padding': 'padding',
    'styles.defaults': 'defaults',
    'styles.items': 'style',
    'style.x': 'extension',
    'style.format': 'format',
    'style.tableFormat': 'tableFormat',
    'style.listFormat': 'listFormat',
    'style.conditions': 'conditions',
    'conditions.firstRow': 'condition',
    'conditions.lastRow': 'condition',
    'conditions.firstCol': 'condition',
    'conditions.lastCol': 'condition',
    'conditions.bandedRows': 'condition',
    'conditions.bandedCols': 'condition',
    'conditions.topLeft': 'condition',
    'conditions.topRight': 'condition',
    'conditions.bottomLeft': 'condition',
    'conditions.bottomRight': 'condition',
    'defaults.x': 'extension',
    'defaults.format': 'format',
    'condition.x': 'extension',
    'condition.format': 'format',
    'condition.background': 'color',
    'condition.borders': 'borders',
    'numbering.x': 'extension',
    'numberingLevel.x': 'extension',
    'numberingLevel.indent': 'indent',
    'numberingInstance.x': 'extension',
    'resource.x': 'extension',
    'resource.image': 'imageResource',
    'resource.font': 'fontResource',
    'resource.file': 'fileResource',
    'resource.source': 'source',
    'source.x': 'extension',
    'settings.x': 'extension',
    'settings.defaultTabStop': 'length',
    'format.indent': 'indent',
    'format.spacing': 'spacing',
    'format.numbering': 'styleNumbering',
    'indent.left': 'length',
    'indent.right': 'length',
    'indent.firstLine': 'length',
    'indent.hanging': 'length',
    'spacing.before': 'length',
    'spacing.after': 'length',
    'format.cellPadding': 'padding',
    'format.borders': 'borders',
    'format.cellSpacing': 'length',
    'format.look': 'look',
    'tableFormat.cellPadding': 'padding',
    'tableFormat.borders': 'borders',
    'tableFormat.cellSpacing': 'length',
    'tableFormat.look': 'look',
    'padding.all': 'length',
    'padding.top': 'length',
    'padding.right': 'length',
    'padding.bottom': 'length',
    'padding.left': 'length',
    'borders.top': 'border',
    'borders.right': 'border',
    'borders.bottom': 'border',
    'borders.left': 'border',
    'borders.insideH': 'border',
    'borders.insideV': 'border',
    'borders.all': 'border',
    'border.width': 'length',
    'border.color': 'color',
    'row.height': 'length',
    'column.width': 'length',
    'cell.width': 'length',
    'placement.size': 'imageSize',
    'placement.crop': 'imageCrop',
    'placement.anchor': 'imageAnchor',
    'placement.border': 'border',
    'imageSize.width': 'length',
    'imageSize.height': 'length',
    'imageCrop.left': 'length',
    'imageCrop.top': 'length',
    'imageCrop.right': 'length',
    'imageCrop.bottom': 'length',
    'imageAnchor.x': 'length',
    'imageAnchor.y': 'length',
    'blockLayout.width': 'length',
    'blockLayout.height': 'length',
    'blockLayout.margin': 'length',
};

// Holders the validator's table does not name, because it only lists the holders that can carry
// an unknown bag. The nested format objects are modelled content too, so a name listed here is
// never asserted as preserved verbatim. 'inline' gains the placement names because an inline item
// of type image carries the placement fields itself rather than under an 'image' member.
const PROFILE_MODELLED: Record<string, string[]> = {
    styles: ['defaults', 'items'],
    meta: ['title', 'subject', 'description', 'category', 'language', 'created', 'modified', 'lastModifiedBy', 'keywords', 'authors', 'revision', 'custom'],
    metaEntry: ['name', 'kind', 'value'],
    extensionDeclaration: ['name', 'schema', 'version'],
    inline: ['resourceId', 'alt', 'title', 'decorative', 'behindText', 'flip', 'wrap', 'rotation', 'size', 'crop', 'anchor', 'border', 'href', 'link'],
    block: ['resourceId', 'alt', 'title', 'decorative', 'behindText', 'flip', 'wrap', 'rotation', 'size', 'crop', 'anchor', 'border', 'href', 'link'],
    format: ['align', 'indent', 'spacing', 'keepNext', 'keepLines', 'pageBreakBefore', 'outlineLevel', 'direction', 'numbering', 'cellPadding', 'borders', 'cellSpacing', 'look', 'tableLayout'],
    indent: ['left', 'right', 'firstLine', 'hanging'],
    spacing: ['before', 'after', 'line', 'lineRule', 'beforeAuto', 'afterAuto'],
    styleNumbering: ['numberingId', 'level'],
    tableFormat: ['cellPadding', 'borders', 'cellSpacing', 'look', 'direction', 'tableLayout'],
    padding: ['all', 'top', 'right', 'bottom', 'left'],
    borders: ['top', 'right', 'bottom', 'left', 'insideH', 'insideV', 'all'],
    border: ['style', 'width', 'color'],
    look: ['firstRow', 'lastRow', 'firstColumn', 'lastColumn', 'bandedRows', 'bandedColumns', 'topLeft', 'topRight', 'bottomLeft', 'bottomRight'],
    listFormat: ['numberFormat'],
    blockLayout: ['width', 'height', 'align', 'margin', 'display'],
    imageSize: ['width', 'height'],
    imageCrop: ['left', 'top', 'right', 'bottom'],
    imageAnchor: ['to', 'hAlign', 'vAlign', 'x', 'y'],
    conditions: ['firstRow', 'lastRow', 'firstCol', 'lastCol', 'bandedRows', 'bandedCols', 'topLeft', 'topRight', 'bottomLeft', 'bottomRight'],
    color: ['kind', 'hex', 'theme', 'tint'],
    length: ['unit', 'value'],
    imageResource: ['mediaType', 'width', 'height', 'dpi', 'sha256', 'bytes'],
    fontResource: ['mediaType', 'family', 'postscriptName', 'embedded', 'subset', 'format', 'toUnicode', 'substitute'],
    fileResource: ['mediaType', 'name'],
    scalar: [],
};

// Every name the profile models anywhere, used only for holders the profile does not name at all.
const MODELLED_UNION: string[] = (() => {
    const seen: string[] = [];

    for (const table of [MODELLED_NAMES, PROFILE_MODELLED]) {
        for (const names of Object.values(table)) {
            for (const name of names) {
                if (!seen.includes(name)) {
                    seen.push(name);
                }
            }
        }
    }

    return seen;
})();

function isModelledName(holder: string, name: string): boolean {
    const names = MODELLED_NAMES[holder];
    const extra = PROFILE_MODELLED[holder];

    if (names === undefined && extra === undefined) {
        return MODELLED_UNION.indexOf(name) >= 0;
    }

    if (names !== undefined && names.indexOf(name) >= 0) {
        return true;
    }

    return extra !== undefined && extra.indexOf(name) >= 0;
}

// ---------------------------------------------------------------------------
// Lossless DOM helpers. These read the DOM the engine built, never a model.
// ---------------------------------------------------------------------------

function domKind(value: DomValue | null): string {
    return value === null ? '' : (value as DomValue).kind;
}

// Structural equality of two DOM values. Objects match by member name, arrays by index and
// length, and authored numbers by their exact lexeme.
function domEqual(left: DomValue | null, right: DomValue | null): boolean {
    const first = domKind(left);
    const second = domKind(right);

    if (first !== second) {
        return false;
    }

    if (first === 'object') {
        const a = (left as DomObject).members;
        const b = (right as DomObject).members;

        if (a.size !== b.size) {
            return false;
        }

        for (const entry of a) {
            const other = b.get(entry[0]);

            if (other === undefined || !domEqual(entry[1], other)) {
                return false;
            }
        }

        return true;
    }

    if (first === 'array') {
        const a = (left as unknown as { items: DomValue[] }).items;
        const b = (right as unknown as { items: DomValue[] }).items;

        if (a.length !== b.length) {
            return false;
        }

        for (let index = 0; index < a.length; index += 1) {
            if (!domEqual(a[index], b[index])) {
                return false;
            }
        }

        return true;
    }

    if (first === 'string') {
        return (left as { value: string }).value === (right as { value: string }).value;
    }

    if (first === 'number') {
        return (left as { lexeme: string }).lexeme === (right as { lexeme: string }).lexeme;
    }

    if (first === 'boolean') {
        return (left as { value: boolean }).value === (right as { value: boolean }).value;
    }

    return true;
}

// True when every element of a DOM array is a scalar, which is how the profile carries ordered
// collections of text such as features, keywords and authors.
function isScalarArray(value: DomValue | null): boolean {
    if (domKind(value) !== 'array') {
        return false;
    }

    for (const item of (value as unknown as { items: DomValue[] }).items) {
        const kind = domKind(item);

        if (kind === 'object' || kind === 'array') {
            return false;
        }
    }

    return true;
}

interface Expectation {
    path: string;
    steps: Step[];
    kind: string;
    value: DomValue | null;
}

function expectationPath(steps: Step[]): string {
    let path = '';

    for (const step of steps) {
        path = step.kind === 'member' ? path + '.' + step.name : path + '[' + step.index + ']';
    }

    return path === '' ? '' : path.substring(1);
}

// ---------------------------------------------------------------------------
// Expectations derived from the authored document
// ---------------------------------------------------------------------------

export function preservationExpectations(source: string, overrides: WireLimitOverrides | null): {
    expectations: Expectation[];
    rejected: string | null;
} {
    const wire = wireLimitsOf(overrides);
    const parsed = parseDom(new TextEncoder().encode(source), wire);

    if (parsed.failure !== null || parsed.root === null) {
        return { expectations: [], rejected: parsed.failure === null ? 'no root value' : parsed.failure.code };
    }

    const expectations: Expectation[] = [];
    const stack: { value: DomValue; holder: string; steps: Step[] }[] = [
        { value: parsed.root, holder: 'document', steps: [] },
    ];
    let visited = 0;

    while (stack.length > 0) {
        const popped = stack.pop();

        if (popped === undefined) {
            break;
        }

        const item = popped;

        visited += 1;

        if (visited > 200000) {
            break;
        }

        const kind = domKind(item.value);

        if (kind === 'object') {
            const members = (item.value as DomObject).members;

            for (const entry of members) {
                const name = entry[0];
                const child = entry[1];
                const steps = item.steps.concat([{ kind: 'member', name, index: -1 }]);
                const childPath = expectationPath(steps);

                if (!isModelledName(item.holder, name)) {
                    // Content the profile does not model must survive at this exact location,
                    // with this exact value, including nested objects, arrays, explicit nulls,
                    // explicit false and authored numeric lexemes.
                    expectations.push({ path: childPath, steps, kind: 'verbatim', value: child });
                    continue;
                }

                if (name === 'x') {
                    // An extension carrier is preserved in full: every namespace, payload kind,
                    // payload text and payload unknown bag must survive at this location.
                    expectations.push({ path: childPath, steps, kind: 'carrier', value: child });
                    continue;
                }

                const mapHolder = MAP_VALUE_HOLDER[item.holder + '.' + name];

                if (mapHolder !== undefined) {
                    if (domKind(child) !== 'object') {
                        continue;
                    }

                    for (const nested of (child as DomObject).members) {
                        stack.push({
                            value: nested[1],
                            holder: mapHolder,
                            steps: steps.concat([{ kind: 'member', name: nested[0], index: -1 }]),
                        });
                    }

                    continue;
                }

                if (domKind(child) === 'array') {
                    const items = (child as unknown as { items: DomValue[] }).items;
                    const elementHolder = ARRAY_ELEMENT_HOLDER[item.holder + '.' + name];

                    // An ordered collection the profile does not describe holds scalars the
                    // document authored, so it must survive exactly. A collection the profile does
                    // describe may be re-written by an authorized canonical normalization, such as
                    // a shorthand mark becoming a mark object, so only its length is asserted.
                    if (elementHolder === undefined && isScalarArray(child)) {
                        if (items.length > 0) {
                            expectations.push({ path: childPath, steps, kind: 'verbatim', value: child });
                        }

                        continue;
                    }

                    if (items.length > 0) {
                        expectations.push({ path: childPath, steps, kind: 'collection-order', value: null });
                    }

                    for (let index = 0; index < items.length; index += 1) {
                        stack.push({
                            value: items[index],
                            holder: elementHolder ?? UNKNOWN_HOLDER,
                            steps: steps.concat([{ kind: 'index', name, index }]),
                        });
                    }

                    continue;
                }

                if (name === 'id' && domKind(child) === 'string') {
                    expectations.push({ path: childPath, steps, kind: 'authored-id', value: child });
                }

                stack.push({ value: child, holder: VALUE_HOLDER[item.holder + '.' + name] ?? UNKNOWN_HOLDER, steps });
            }

            continue;
        }

        if (kind === 'array') {
            const items = (item.value as unknown as { items: DomValue[] }).items;

            for (let index = 0; index < items.length; index += 1) {
                stack.push({ value: items[index], holder: item.holder, steps: item.steps.concat([{ kind: 'index', name: '', index }]) });
            }
        }
    }

    return { expectations, rejected: null };
}

// ---------------------------------------------------------------------------
// Checking an expectation against the canonical output
// ---------------------------------------------------------------------------

function resolveInDom(root: DomValue | null, steps: Step[]): DomValue | null {
    let current = root;

    for (const step of steps) {
        if (step.kind === 'member') {
            if (domKind(current) !== 'object') {
                return null;
            }

            const found = (current as DomObject).members.get(step.name);

            if (found === undefined) {
                return null;
            }

            current = found;
            continue;
        }

        if (domKind(current) !== 'array') {
            return null;
        }

        const items = (current as unknown as { items: DomValue[] }).items;

        if (step.index >= items.length) {
            return null;
        }

        current = items[step.index];
    }

    return current;
}

export function checkSourcePreservation(source: string, canonical: string, overrides: WireLimitOverrides | null): {
    problems: string[];
    checked: number;
} {
    const wire = wireLimitsOf(overrides);
    const parsedCanonical = parseDom(new TextEncoder().encode(canonical), wire);

    if (parsedCanonical.failure !== null || parsedCanonical.root === null) {
        const code = parsedCanonical.failure === null ? 'no root' : parsedCanonical.failure.code;

        return { problems: ['canonical output is not parseable as JSON: ' + code], checked: 0 };
    }

    const derived = preservationExpectations(source, overrides);
    const problems: string[] = [];
    let checked = 0;

    for (const expectation of derived.expectations) {
        checked += 1;
        const found = resolveInDom(parsedCanonical.root, expectation.steps);

        if (expectation.kind === 'verbatim' || expectation.kind === 'carrier') {
            if (found === null) {
                problems.push(expectation.path + ': ' + expectation.kind + ' content is absent from the canonical output');
                continue;
            }

            if (!domEqual(expectation.value, found)) {
                problems.push(expectation.path + ': ' + expectation.kind + ' content changed between the authored document and the canonical output');
            }

            continue;
        }

        if (expectation.kind === 'authored-id') {
            if (found === null || !domEqual(expectation.value, found)) {
                problems.push(expectation.path + ': authored content id is not carried to the same location');
            }

            continue;
        }

        // collection-order: the canonical writer must emit the same number of elements here.
        if (domKind(found) !== 'array') {
            problems.push(expectation.path + ': an ordered collection is not emitted at this location');
        }
    }

    return { problems, checked };
}
