// WE-M1.4-P.1 (WP3): the rendering coverage tables as data (RenderingCoverage §2/§3/§4).
//
// Keeping the reviewed matrices as data rather than as conditionals scattered through the renderer is what makes them
// directly testable, and it keeps one definition of each row. The two columns are deliberately separate: `render` says
// what the projection shows, `mutation` says what the accepted engine authorizes at that construct. The P.0 review
// (Q-P08) requires that these never be conflated - rendering authorization does not imply mutation authorization -
// so the renderer reads only `render` and nothing in P.1 reads `mutation`.

/** How a block is projected. */
export const BLOCK_RENDER = {
    /** Projected into the flow with its own content. */
    flow: 'flow',
    /** Projected read-only: structure visible, no editing affordance. */
    readOnly: 'read-only',
    /** Replaced by a renderer-owned placeholder; canonical content untouched. */
    placeholder: 'placeholder',
} as const;

/**
 * The accepted canonical block types (`KNOWN_BLOCK_TYPES`, validator line 849). An `ext:<vendor>.<name>` type is
 * permitted by the validator but is not one of these, and is handled by the extension rule in the renderer.
 */
export const KNOWN_BLOCK_TYPES: readonly string[] = [
    'paragraph',
    'heading',
    'list',
    'blockquote',
    'code',
    'table',
    'image',
    'horizontalRule',
    'pageBreak',
    'group',
    'opaque',
] as const;

/**
 * Block coverage. `mutation` is recorded as `none` everywhere at P.1 because P.1 implements no mutation at all; the
 * accepted WE-M1.4 command coverage is reconciled per command family at P.3, and this column is where that reconciliation
 * will be recorded rather than being inferred from `render`.
 */
export const BLOCK_COVERAGE: Record<string, { render: string; caretTarget: boolean; mutation: string }> = {
    paragraph: { render: BLOCK_RENDER.flow, caretTarget: true, mutation: 'none' },
    heading: { render: BLOCK_RENDER.flow, caretTarget: true, mutation: 'none' },
    code: { render: BLOCK_RENDER.flow, caretTarget: true, mutation: 'none' },
    blockquote: { render: BLOCK_RENDER.readOnly, caretTarget: false, mutation: 'none' },
    group: { render: BLOCK_RENDER.readOnly, caretTarget: false, mutation: 'none' },
    list: { render: BLOCK_RENDER.readOnly, caretTarget: false, mutation: 'none' },
    table: { render: BLOCK_RENDER.readOnly, caretTarget: false, mutation: 'none' },
    image: { render: BLOCK_RENDER.placeholder, caretTarget: false, mutation: 'none' },
    horizontalRule: { render: BLOCK_RENDER.placeholder, caretTarget: false, mutation: 'none' },
    pageBreak: { render: BLOCK_RENDER.placeholder, caretTarget: false, mutation: 'none' },
    opaque: { render: BLOCK_RENDER.placeholder, caretTarget: false, mutation: 'none' },
};

/**
 * Inline coverage. Logical lengths follow the accepted model: text contributes its code-point length, a line break and
 * a tab each contribute one unit, and every atomic or unsupported inline contributes exactly one unit with no editable
 * interior (amendment F03.4).
 */
export const INLINE_COVERAGE: Record<string, { render: string; logicalUnits: number }> = {
    text: { render: 'text', logicalUnits: -1 },
    lineBreak: { render: 'break', logicalUnits: 1 },
    tab: { render: 'tab', logicalUnits: 1 },
    image: { render: 'placeholder', logicalUnits: 1 },
    noteRef: { render: 'placeholder', logicalUnits: 1 },
    field: { render: 'placeholder', logicalUnits: 1 },
    bookmark: { render: 'placeholder', logicalUnits: 1 },
    symbol: { render: 'placeholder', logicalUnits: 1 },
    math: { render: 'placeholder', logicalUnits: 1 },
    contentControl: { render: 'placeholder', logicalUnits: 1 },
    opaque: { render: 'placeholder', logicalUnits: 1 },
};

/**
 * The mark kinds the accepted transaction layer authorizes (`AUTHORIZED_MARK_TYPES`, markMutation.ts line 188). Typed
 * as a string list rather than a literal tuple because the renderer tests a canonical `type` string against it.
 */
export const AUTHORIZED_MARK_TYPES: readonly string[] = [
    'bold',
    'italic',
    'underline',
    'strike',
    'subscript',
    'superscript',
    'code',
    'smallCaps',
    'allCaps',
    'hidden',
    'color',
    'highlight',
    'link',
    'style',
] as const;

/** The mark kinds whose mutation semantics are deferred (markMutation.ts line 189). They may appear in a document. */
export const DEFERRED_MARK_TYPES: readonly string[] = [
    'font',
    'fontSize',
    'letterSpacing',
    'scale',
    'position',
    'language',
    'direction',
    'comment',
    'insertion',
    'deletion',
    'formatChange',
] as const;

/**
 * The mark kinds that carry no payload (`BARE_MARK_TYPES`). A payload authored on one of them is a canonical
 * violation the validator refuses, and the renderer must not invent a rendering for it.
 */
export const BARE_MARK_TYPES = ['bold', 'italic', 'code', 'smallCaps', 'allCaps', 'hidden', 'subscript', 'superscript'] as const;

/**
 * The renderer-owned colour token table (amendment F06.2). Keys are the canonical `ColorValue.hex` digits without a
 * leading `#`, which is the shape the model stores (the canonical writer emits `'#' + hex`), and only a `kind: 'hex'`
 * value is ever looked up. A theme colour, an 8-digit value and any unlisted value get no styling plus an affordance;
 * nothing authored is written into a DOM `style` attribute or a URL.
 */
export const COLOR_TOKENS: Record<string, string> = {
    '000000': 'we-ink',
    'ffffff': 'we-paper',
    'ff0000': 'we-accentRed',
    '0000ff': 'we-accentBlue',
    '008000': 'we-accentGreen',
    '808080': 'we-accentGrey',
    'ffff00': 'we-highlightYellow',
};

/** The renderer-owned style token table (amendment F06.2). A `styleId` not listed here gets no styling. */
export const STYLE_TOKENS: Record<string, string> = {
    'we-body': 'we-body',
    'we-note': 'we-note',
    'we-title': 'we-title-token',
};

/** True when a block type is one the accepted validator recognizes rather than an extension or unknown name. */
export function isKnownBlockType(type: string): boolean {
    return Object.keys(BLOCK_COVERAGE).indexOf(type) >= 0;
}

/** True when an inline type is one the accepted validator recognizes. */
export function isKnownInlineType(type: string): boolean {
    return Object.keys(INLINE_COVERAGE).indexOf(type) >= 0;
}

/** True for the canonical extension name form `ext:<vendor>.<name>`. */
export function isExtensionName(name: string): boolean {
    if (!name.startsWith('ext:')) {
        return false;
    }
    const rest = name.substring(4);
    if (rest.length === 0) {
        return false;
    }
    return rest.indexOf('.') >= 0;
}
