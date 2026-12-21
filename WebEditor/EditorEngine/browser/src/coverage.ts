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
 * Block coverage. `mutation` was recorded as `none` everywhere at P.1 because P.1 implements no mutation at all. P.3
 * reconciles it per command family, as this column was reserved for: the value names the accepted WE-M1.4 command families
 * the browser layer can reach for that block type, and `none` means the projection is read-only or a placeholder, so no
 * accepted command addresses it. It is a coverage statement, not a permission - the engine remains the authority on
 * whether any particular command is accepted for a particular occurrence.
 */
export const BLOCK_COVERAGE: Record<string, { render: string; caretTarget: boolean; mutation: string }> = {
    // `split-merge` is the `splitBlock`/`mergeBlocks` family, which the accepted structural layer restricts to
    // `paragraph`; `mark` is the `setMarks`/`clearMarks` family, which the accepted mark layer accepts on paragraph,
    // heading and code containers only.
    paragraph: { render: BLOCK_RENDER.flow, caretTarget: true, mutation: 'text-structural-mark' },
    heading: { render: BLOCK_RENDER.flow, caretTarget: true, mutation: 'text-mark' },
    code: { render: BLOCK_RENDER.flow, caretTarget: true, mutation: 'text-mark' },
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
 * The renderer-owned text-colour token table (amendment F06.2). Keys are the canonical `ColorValue.hex` digits without a
 * leading `#`, which is the shape the model stores (the canonical writer emits `'#' + hex`), and only a `kind: 'hex'`
 * value is ever looked up. A theme colour, an 8-digit value and any unlisted value get no styling plus an affordance;
 * nothing authored is written into a DOM `style` attribute or a URL.
 *
 * P.3 §6.3 makes this table the single authority for what a text colour *looks like*: a value is only claimed as supported
 * when it has an entry here, so the toolbar palette, the renderer and the verification suite all name the same set.
 */
export const COLOR_TOKENS: Record<string, string> = {
    '000000': 'we-ink',
    'ffffff': 'we-paper',
    'ff0000': 'we-accentRed',
    '0000ff': 'we-accentBlue',
    '008000': 'we-accentGreen',
    '808080': 'we-accentGrey',
    '800080': 'we-accentPurple',
    'ff8c00': 'we-accentOrange',
    '008080': 'we-accentTeal',
    // WE-M1.4-A4 (Amendment A4): this value used to borrow `we-highlightYellow`, a background rule, so an imported
    // yellow foreground was painted as a yellow background. The token below is a foreground rule of its own. The value
    // is deliberately absent from `COLOR_PALETTE` - the toolbar still does not offer yellow text - but an imported
    // canonical colour is rendered, not refused.
    'ffff00': 'we-colorYellow',
};

/**
 * The renderer-owned highlight token table (P.3 §6.3). Before P.3 the renderer styled a `highlight` mark with one
 * hard-coded background regardless of the mark's own colour value, so a canonical highlight colour could be stored
 * without ever being visibly rendered - exactly the claim §6.3 forbids. The `highlight` case now goes through this
 * lookup with the same unmapped fallback the `color` case uses, and the palette below is the set the toolbar offers.
 */
export const HIGHLIGHT_TOKENS: Record<string, string> = {
    'ffff00': 'we-highlightYellow',
    'c0c0c0': 'we-highlightSilver',
    '90e0a0': 'we-highlightGreen',
    'a0d0ff': 'we-highlightBlue',
    'ffb0b0': 'we-highlightRose',
};

/** The renderer-owned style token table (amendment F06.2). A `styleId` not listed here gets no styling. */
export const STYLE_TOKENS: Record<string, string> = {
    'we-body': 'we-body',
    'we-note': 'we-note',
    'we-title': 'we-title-token',
};

/**
 * The mark kinds P.3 exposes as toolbar controls (directive §6.1). Each is an existing canonical mark capability,
 * authored through `setMarks`/`clearMarks` with the existing payload definitions; nothing here invents a mark property,
 * a colour representation or a style semantic. The other authorized kinds (`code`, `smallCaps`, `allCaps`, `hidden`,
 * `style`) stay readable and preserved without a toolbar control (§6.6).
 */
export const P3_MARK_CONTROLS = [
    'bold',
    'italic',
    'underline',
    'strike',
    'superscript',
    'subscript',
    'color',
    'highlight',
    'link',
] as const;

/**
 * The exact mark kinds the clear-formatting control removes (§6.4): the nine exposed kinds above, and nothing else.
 * Deferred kinds, revision-family metadata, protected content, unsupported extension metadata and every block or
 * document property are outside the list, and `clearMarks` removes by kind while ignoring attributes, so a colour or
 * highlight of any value is removed by naming its kind.
 */
export const CLEAR_FORMATTING_MARKS: readonly string[] = P3_MARK_CONTROLS;

/**
 * The text-colour palette the toolbar offers, as canonical `ColorValue` hex digits (no `#`). Every entry has a renderer
 * class in `COLOR_TOKENS`, which is what makes it a supported colour rather than a stored one. Removal is a separate
 * control and clears the `color` kind by name.
 */
export const COLOR_PALETTE: readonly string[] = [
    'ff0000',
    '0000ff',
    '008000',
    '800080',
    'ff8c00',
    '008080',
    '808080',
    '000000',
];

/** The highlight palette the toolbar offers, under the same rule as `COLOR_PALETTE`. Removal clears the `highlight` kind. */
export const HIGHLIGHT_PALETTE: readonly string[] = [
    'ffff00',
    'c0c0c0',
    '90e0a0',
    'a0d0ff',
    'ffb0b0',
];

/** True when a hex digit string is one the renderer can actually display as a text colour. */
export function isSupportedColorHex(hex: string): boolean {
    return Object.prototype.hasOwnProperty.call(COLOR_TOKENS, hex.toLowerCase());
}

/** True when a hex digit string is one the renderer can actually display as a highlight colour. */
export function isSupportedHighlightHex(hex: string): boolean {
    return Object.prototype.hasOwnProperty.call(HIGHLIGHT_TOKENS, hex.toLowerCase());
}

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
