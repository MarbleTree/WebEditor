// WE-M1.4-P.3 (WP1 F-P3-02): the single authority table that says which browser event owns which editing intent.
//
// The inherited InteractionContract §2 made listener *registration order* the mechanism that kept one event path from
// dispatching an intent another path had already dispatched. F-P3-02 replaces that: every editing intent has exactly one
// named owner, and a handler acts only when this table names it as that handler's own intent. Two handlers can therefore
// be attached in any order, in either direction, and still dispatch at most once - the disjointness of their key and
// inputType sets is a published fact of this module rather than an emergent property of attach order.
//
// The module deliberately imports nothing from `selection.ts`, `editing.ts` or `session.ts`. Both the navigation handler
// and the editing handler read this table, so putting it anywhere else would create an import cycle.
//
// What the table records, per browser event:
//   - `owner`: which handler is authoritative for the intent - `editing`, `navigation`, `history`, `clipboard`,
//     `composition` or `none`;
//   - `gesture`: the intent's name, shared by every event path that can express it. This is the identity the
//     generation-qualified intent slot compares, and it is what makes a secondary event recognisable as a duplicate
//     of an intent already dispatched (directive §9.4);
//   - `supported`: whether P.3 has an accepted canonical representation for it. A recognized intent with none is
//     still owned, still cancelled inside the editing context, and still diagnosed - it is never silently allowed and
//     never approximated (contract §1: "Silently allowed is not a permitted classification").
//
// Nothing here decides whether the caret is the editor's: that is the F-P3-01 ownership gate's job, and this table is
// consulted only after it. Nothing here constructs a command either; command construction stays in `editing.ts`.

/**
 * The handler that owns an intent. `none` means no handler acts on the event at all.
 *
 * `clipboard` was added by P.3 WP6: directive §2.2 makes the clipboard events the primary authority for copy, cut and
 * paste, so the `beforeinput` and `input` events a browser fires afterwards are secondary for the same intent. Naming
 * that owner is what lets the editing handler cancel them without ever dispatching a second mutation (directive §8.3).
 */
export const INTENT_OWNER = {
    editing: 'editing',
    navigation: 'navigation',
    history: 'history',
    clipboard: 'clipboard',
    // WE-M1.4-P.4.2b: the composition session is a handler of its own. Naming it here is what keeps WP4 honest - an
    // IME-owned key or inputType is not an editing intent and not a navigation intent, so neither of those handlers may
    // act on it while a composition is in progress - without making either handler guess at the other's scope.
    composition: 'composition',
    none: 'none',
} as const;

/** An intent recognized by the table but with no accepted canonical representation in P.3. */
export const INTENT_SUPPORT = {
    supported: 'supported',
    deferred: 'deferred',
    refused: 'refused',
} as const;

/** The classification of one `KeyboardEvent`, as this table's answer. */
export interface KeyIntent {
    /** The `KeyboardEvent.key` this answer was derived from. */
    key: string;
    owner: string;
    gesture: string;
    support: string;
    /** A short reason naming why an unsupported key is unsupported. Bounded, and never derived from document content. */
    reason: string;
}

/** The classification of one `InputEvent`, as this table's answer. */
export interface InputIntent {
    /** The `InputEvent.inputType` this answer was derived from. */
    inputType: string;
    owner: string;
    gesture: string;
    support: string;
    reason: string;
    /**
     * Whether this event can be a session-dispatched intent, a composition artefact, or only ever an unexpected
     * native mutation. The `input` handler and the `beforeinput` handler read different halves of this, which is
     * why it is published here rather than derived at each call site.
     */
    classification: string;
}

/**
 * The keys that carry no intent of their own. They are listed rather than inferred from "not in the table", so a
 * modifier press can never be mistaken for an unreviewed key - the contract's §3.3 "modifier-only" row.
 */
const NON_INTENT_KEYS = [
    'Shift',
    'Control',
    'Alt',
    'Meta',
    'AltGraph',
    'CapsLock',
    'Dead',
    'Process',
    'Unidentified',
];

/**
 * True when a platform word/page modifier is held.
 *
 * `ctrlKey` and `metaKey` are treated as one class because which one carries word navigation is platform-dependent
 * (Windows/Linux use Ctrl, macOS uses the Command key for the same gesture). Treating them apart would make one user
 * gesture supported on one platform and refused on another, which is a defect the contract does not authorize.
 * `altKey` is excluded: an Alt combination is composition-adjacent (contract §3.3, last row) and carries no intent here.
 */
function hasPlatformModifier(event: KeyboardEvent): boolean {
    return event.ctrlKey || event.metaKey;
}

/**
 * The navigation gestures P.4.2a recognizes (directive §1 table).
 *
 * `caretBackward`/`caretForward` are the accepted P.3 logical grapheme movements and keep their existing engine-cursor
 * path. The remaining gestures are the newly authorized visual-line, word and document-boundary movements, and their
 * names are the `NavigationIntent` values `navigation.ts` consumes - one vocabulary for one gesture, so the keyboard
 * table and the navigator cannot drift apart.
 *
 * `pageNavigation` and `unsupportedNavigation` are recognized and owned but have no destination: Page Up/Down and
 * Ctrl+Up/Down are excluded by the P.4.2a directive, and any other key in the navigation family stays refused.
 */
export const NAVIGATION_GESTURE = {
    caretBackward: 'caretBackward',
    caretForward: 'caretForward',
    lineBackward: 'lineBackward',
    lineForward: 'lineForward',
    lineStart: 'lineStart',
    lineEnd: 'lineEnd',
    wordBackward: 'wordBackward',
    wordForward: 'wordForward',
    documentStart: 'documentStart',
    documentEnd: 'documentEnd',
    pageNavigation: 'pageNavigation',
    unsupportedNavigation: 'unsupportedNavigation',
} as const;

/**
 * The navigation gesture for a `(key, platform modifier)` pair.
 *
 * `keyIntentOf` and the Playground navigation probe both answer through this one function, so the synthetic probe
 * cannot classify a gesture the real keyboard handler would not classify, or vice versa (directive §2.3: navigation must
 * not be Playground-specific behaviour).
 *
 * | Key | Modifier | Gesture |
 * |---|---|---|
 * | Left / Right | none | logical grapheme movement |
 * | Left / Right | Ctrl | word boundary |
 * | Up / Down | none | visual line |
 * | Up / Down | Ctrl | page movement - excluded |
 * | Home / End | none | visual-line boundary |
 * | Home / End | Ctrl | document boundary |
 * | PageUp / PageDown | any | page movement - excluded |
 *
 * `Shift` is deliberately absent: it never changes which gesture a key carries, only whether the focus endpoint or the
 * caret moves. That is the caller's business, and folding it in here would make the table 2x larger for no distinction.
 */
export function navigationGestureOf(key: string, control: boolean): string {
    if (key === 'ArrowLeft' || key === 'ArrowRight') {
        if (control) {
            return key === 'ArrowLeft' ? NAVIGATION_GESTURE.wordBackward : NAVIGATION_GESTURE.wordForward;
        }
        return key === 'ArrowLeft' ? NAVIGATION_GESTURE.caretBackward : NAVIGATION_GESTURE.caretForward;
    }
    if (key === 'ArrowUp' || key === 'ArrowDown') {
        // Ctrl+Up/Down is page or scroll movement, which the P.4.2a directive excludes ("Page Up/Down navigation ... remain
        // deferred"). It stays owned by navigation so it is cancelled and diagnosed rather than left to the browser.
        if (control) {
            return NAVIGATION_GESTURE.pageNavigation;
        }
        return key === 'ArrowUp' ? NAVIGATION_GESTURE.lineBackward : NAVIGATION_GESTURE.lineForward;
    }
    if (key === 'Home' || key === 'End') {
        if (control) {
            return key === 'Home' ? NAVIGATION_GESTURE.documentStart : NAVIGATION_GESTURE.documentEnd;
        }
        return key === 'Home' ? NAVIGATION_GESTURE.lineStart : NAVIGATION_GESTURE.lineEnd;
    }
    if (key === 'PageUp' || key === 'PageDown') {
        return NAVIGATION_GESTURE.pageNavigation;
    }
    return NAVIGATION_GESTURE.unsupportedNavigation;
}

/**
 * The `keydown` authority table (directive §2.2, contract §3.3 as amended by P.3).
 *
 * | Intent | Primary authority |
 * |---|---|
 * | Left/Right and Shift navigation | `keydown` |
 * | Backspace and Delete | `keydown` |
 * | Enter | `keydown` |
 * | Copy, cut and paste | clipboard events |
 * | Formatting | explicit toolbar commands |
 * | Unexpected native mutation | `input` and mutation observation |
 *
 * Navigation keys answer `navigation` so the editing handler never touches them, and deletion/insertion keys answer
 * `editing` so the navigation handler never touches them. Home/End stay deferred for P.3 (directive §2.2: "do not
 * approximate visual-line behavior") but are still owned by navigation, which is what makes them cancelled and
 * diagnosed inside the editing context rather than left to the browser.
 */
export function keyIntentOf(event: KeyboardEvent): KeyIntent {
    const key = event.key;
    const modifier = hasPlatformModifier(event);
    const answer = (owner: string, gesture: string, support: string, reason: string): KeyIntent => ({
        key,
        owner,
        gesture,
        support,
        reason,
    });

    if (NON_INTENT_KEYS.indexOf(key) >= 0) {
        return answer(INTENT_OWNER.none, '', INTENT_SUPPORT.supported, '');
    }

    // WE-M1.5-C WP1: undo and redo are now editor-owned intents. The row keeps its `history` owner - which is what kept
    // the editing and navigation handlers from ever claiming a history gesture, and what still keeps a native history event
    // out of their hands - but it is no longer refused: the editing handler routes it to the session's own `undo`/`redo`
    // operations and cancels the event, so the browser's document history can never bypass canonical transaction authority
    // (contract §3.8, AD-P07, as amended by WE-M1.5-C). The platform modifier is what opens the family, so Ctrl works on
    // Windows and Linux and Command works on macOS with no platform branch here.
    //
    // Shift *does* change which gesture this key carries, which is the one place the table reads it: Ctrl+Z is undo and
    // Ctrl+Shift+Z is redo, while Ctrl+Y is redo with or without Shift. An Alt combination stays composition-adjacent and
    // outside the family, matching the navigation family's answer for the same modifier.
    if ((key === 'z' || key === 'Z' || key === 'y' || key === 'Y') && modifier) {
        const direction = key === 'y' || key === 'Y' || event.shiftKey ? 'redo' : 'undo';
        if (event.altKey) {
            return answer(INTENT_OWNER.history, direction, INTENT_SUPPORT.refused,
                'an Alt combination is composition-adjacent and carries no history intent');
        }
        return answer(INTENT_OWNER.history, direction, INTENT_SUPPORT.supported, '');
    }

    // Navigation. Every key in this family is owned by the navigation handler, so it is cancelled inside the editing
    // context and diagnosed rather than left to uncontrolled native navigation (P.3 contract §3.3, preserved by the P.4.2a
    // directive). Which of them now has a destination is P.4.2a's question, answered by `navigationGestureOf`.
    if (key === 'ArrowLeft' || key === 'ArrowRight' || key === 'ArrowUp' || key === 'ArrowDown'
        || key === 'Home' || key === 'End' || key === 'PageUp' || key === 'PageDown') {
        if (event.altKey) {
            return answer(INTENT_OWNER.navigation, NAVIGATION_GESTURE.unsupportedNavigation, INTENT_SUPPORT.refused,
                'an Alt combination is composition-adjacent and carries no navigation intent');
        }
        const gesture = navigationGestureOf(key, modifier);
        if (gesture === NAVIGATION_GESTURE.pageNavigation) {
            return answer(INTENT_OWNER.navigation, gesture, INTENT_SUPPORT.refused,
                'page navigation is not authorized by this milestone');
        }
        if (gesture === NAVIGATION_GESTURE.unsupportedNavigation) {
            return answer(INTENT_OWNER.navigation, gesture, INTENT_SUPPORT.refused,
                'the ' + key + ' key\'s movement semantics are not established by the engine\'s published cursor API');
        }
        return answer(INTENT_OWNER.navigation, gesture, INTENT_SUPPORT.supported, '');
    }

    if (key === 'Enter') {
        // Shift+Enter is a soft break, which is a canonical `lineBreak` inline the P.3 scope defers. It is owned and
        // refused rather than left to the browser, which would insert a literal newline into the projection.
        if (event.shiftKey) {
            return answer(INTENT_OWNER.editing, 'softBreak', INTENT_SUPPORT.deferred,
                'soft-break insertion is deferred; a literal newline is not a canonical inline structure');
        }
        return answer(INTENT_OWNER.editing, 'enter', INTENT_SUPPORT.supported, '');
    }

    if (key === 'Backspace') {
        if (modifier) {
            return answer(INTENT_OWNER.editing, 'deleteWordBackward', INTENT_SUPPORT.refused,
                'word-granular deletion would introduce a competing word segmentation (AD-P05)');
        }
        return answer(INTENT_OWNER.editing, 'backspace', INTENT_SUPPORT.supported, '');
    }

    if (key === 'Delete') {
        if (modifier) {
            return answer(INTENT_OWNER.editing, 'deleteWordForward', INTENT_SUPPORT.refused,
                'word-granular deletion would introduce a competing word segmentation (AD-P05)');
        }
        return answer(INTENT_OWNER.editing, 'delete', INTENT_SUPPORT.supported, '');
    }

    if (key === 'Tab') {
        // Tab authoring is deferred (directive §5.3). It is owned and refused because an uncancelled Tab would have
        // the browser insert a literal tab character as text, which is not the canonical `tab` inline.
        return answer(INTENT_OWNER.editing, event.shiftKey ? 'dedent' : 'tab', INTENT_SUPPORT.deferred,
            'tab authoring is deferred; a literal tab character is not a canonical inline structure');
    }

    // WE-M1.4-P.4.2b: Escape is the composition-cancel key. It is owned by the composition session, and it carries no
    // intent at all when no composition is in progress - the handler that reads this row checks that and leaves the key
    // completely alone otherwise, which is what preserves the P.3 behaviour contract §3.3 recorded for it.
    if (key === 'Escape') {
        return answer(INTENT_OWNER.composition, 'escape', INTENT_SUPPORT.supported, '');
    }

    // A printable character carries no keydown intent because text is taken from `beforeinput` (contract §3.3: "do not
    // rely solely on keydown for text input").
    return answer(INTENT_OWNER.none, '', INTENT_SUPPORT.supported, '');
}

/**
 * The `beforeinput` authority table, by `inputType` (contract §3.1 as amended by P.3).
 *
 * Every `inputType` the browser can produce gets an answer here, and an unlisted one answers `unknown` rather than
 * being ignored: a new browser behaviour must not become an unreviewed mutation path (contract §3.1, last row).
 *
 * The `gesture` values are shared with `keyIntentOf` wherever the two events express the same intent, which is what
 * lets the intent slot recognise a secondary `beforeinput` as a duplicate of a `keydown` already dispatched.
 */
const BEFORE_INPUT_TABLE: readonly {
    inputType: string;
    owner: string;
    gesture: string;
    support: string;
    reason: string;
}[] = [
    {
        // An `insertText` carrying no data is the IME candidate channel, not ordinary typing; `inputIntentOf`
        // reclassifies that case below rather than treating it as an insertion of the empty string.
        inputType: 'insertText',
        owner: INTENT_OWNER.editing,
        gesture: 'insertText',
        support: INTENT_SUPPORT.supported,
        reason: '',
    },
    {
        inputType: 'insertParagraph',
        owner: INTENT_OWNER.editing,
        gesture: 'enter',
        support: INTENT_SUPPORT.supported,
        reason: '',
    },
    {
        inputType: 'deleteContentBackward',
        owner: INTENT_OWNER.editing,
        gesture: 'backspace',
        support: INTENT_SUPPORT.supported,
        reason: '',
    },
    {
        inputType: 'deleteContentForward',
        owner: INTENT_OWNER.editing,
        gesture: 'delete',
        support: INTENT_SUPPORT.supported,
        reason: '',
    },
    {
        inputType: 'deleteContent',
        owner: INTENT_OWNER.editing,
        gesture: 'deleteSelection',
        support: INTENT_SUPPORT.supported,
        reason: '',
    },
    {
        inputType: 'insertLineBreak',
        owner: INTENT_OWNER.editing,
        gesture: 'softBreak',
        support: INTENT_SUPPORT.deferred,
        reason: 'soft-break insertion is deferred; a literal newline is not a canonical inline structure',
    },
    // WE-M1.4-P.4.2b supersedes the P.3 rows for these four inputTypes, and the supersession is recorded rather than
    // silently applied. They were `refused` because P.3 had no composition session; they are now owned by the composition
    // session and `supported`, which is a statement about ownership only - the composition session still dispatches no
    // canonical transaction for an intermediate update (directive §3.4), and the single dispatch it makes is built from
    // the terminal event's own data. Cancelling these events is not an option: the browser renders the composing text
    // they carry, and that rendering is what the operating system's candidate window is positioned against.
    {
        inputType: 'insertCompositionText',
        owner: INTENT_OWNER.composition,
        gesture: 'composition',
        support: INTENT_SUPPORT.supported,
        reason: '',
    },
    {
        inputType: 'deleteCompositionText',
        owner: INTENT_OWNER.composition,
        gesture: 'composition',
        support: INTENT_SUPPORT.supported,
        reason: '',
    },
    {
        inputType: 'deleteCompositionTextBackward',
        owner: INTENT_OWNER.composition,
        gesture: 'composition',
        support: INTENT_SUPPORT.supported,
        reason: '',
    },
    {
        inputType: 'deleteCompositionTextForward',
        owner: INTENT_OWNER.composition,
        gesture: 'composition',
        support: INTENT_SUPPORT.supported,
        reason: '',
    },
    {
        // The `paste` event is the authority for this intent (directive §2.2, §8.3). The editing handler cancels it and
        // never dispatches it, so a paste reaches the document through exactly one command.
        inputType: 'insertFromPaste',
        owner: INTENT_OWNER.clipboard,
        gesture: 'paste',
        support: INTENT_SUPPORT.supported,
        reason: '',
    },
    {
        inputType: 'insertFromPasteAsQuotation',
        owner: INTENT_OWNER.clipboard,
        gesture: 'pasteAsQuotation',
        support: INTENT_SUPPORT.refused,
        reason: 'a block-quote insertion would require block-structure authoring',
    },
    {
        // The `cut` event's own follow-on input. The clipboard handler has already dispatched `deleteSelection` for it.
        inputType: 'deleteByCut',
        owner: INTENT_OWNER.clipboard,
        gesture: 'cut',
        support: INTENT_SUPPORT.supported,
        reason: '',
    },
    {
        inputType: 'insertLink',
        owner: INTENT_OWNER.editing,
        gesture: 'insertLink',
        support: INTENT_SUPPORT.refused,
        reason: 'a hyperlink is a mark command authored through the toolbar, not a browser insertLink intent',
    },
    {
        inputType: 'insertRightPointingBracket',
        owner: INTENT_OWNER.editing,
        gesture: 'listAuthoring',
        support: INTENT_SUPPORT.refused,
        reason: 'list authoring is not authorized in this milestone',
    },
    {
        inputType: 'insertLeftPointingBracket',
        owner: INTENT_OWNER.editing,
        gesture: 'listAuthoring',
        support: INTENT_SUPPORT.refused,
        reason: 'list authoring is not authorized in this milestone',
    },
    {
        inputType: 'deleteSoftLineBackward',
        owner: INTENT_OWNER.editing,
        gesture: 'deleteSoftLineBackward',
        support: INTENT_SUPPORT.refused,
        reason: 'line-granular deletion has no accepted single command',
    },
    {
        inputType: 'deleteHardLineBackward',
        owner: INTENT_OWNER.editing,
        gesture: 'deleteHardLineBackward',
        support: INTENT_SUPPORT.refused,
        reason: 'line-granular deletion has no accepted single command',
    },
    {
        inputType: 'deleteEntireSoftLine',
        owner: INTENT_OWNER.editing,
        gesture: 'deleteEntireSoftLine',
        support: INTENT_SUPPORT.refused,
        reason: 'line-granular deletion has no accepted single command',
    },
    {
        inputType: 'deleteSoftLineForward',
        owner: INTENT_OWNER.editing,
        gesture: 'deleteSoftLineForward',
        support: INTENT_SUPPORT.refused,
        reason: 'line-granular deletion has no accepted single command',
    },
    {
        inputType: 'deleteHardLineForward',
        owner: INTENT_OWNER.editing,
        gesture: 'deleteHardLineForward',
        support: INTENT_SUPPORT.refused,
        reason: 'line-granular deletion has no accepted single command',
    },
    {
        inputType: 'deleteWordBackward',
        owner: INTENT_OWNER.editing,
        gesture: 'deleteWordBackward',
        support: INTENT_SUPPORT.refused,
        reason: 'word segmentation is not an engine concept; introducing it would be a competing segmentation rule',
    },
    {
        inputType: 'deleteWordForward',
        owner: INTENT_OWNER.editing,
        gesture: 'deleteWordForward',
        support: INTENT_SUPPORT.refused,
        reason: 'word segmentation is not an engine concept; introducing it would be a competing segmentation rule',
    },
    {
        inputType: 'deleteUncollapsedChars',
        owner: INTENT_OWNER.editing,
        gesture: 'deleteUncollapsedChars',
        support: INTENT_SUPPORT.refused,
        reason: 'the caret-collapse convention this inputType depends on is not an accepted command concept',
    },
    // WE-M1.5-C WP1: the same amendment as the keydown row above. `historyUndo`/`historyRedo` keep their `history` owner
    // and are now supported, because the editing handler answers them with the session's own restoration rather than
    // refusing them. They remain *secondary* for the gesture: `keydown` is the primary authority, and a history event with
    // no editor-owned intent behind it at this generation is cancelled and counted as a native-history refusal rather than
    // dispatched, which is what keeps the browser's document history from ever mutating the projection.
    {
        inputType: 'historyUndo',
        owner: INTENT_OWNER.history,
        gesture: 'undo',
        support: INTENT_SUPPORT.supported,
        reason: '',
    },
    {
        inputType: 'historyRedo',
        owner: INTENT_OWNER.history,
        gesture: 'redo',
        support: INTENT_SUPPORT.supported,
        reason: '',
    },
];

/** The `formatText*` family, which the contract refuses as a group rather than one row at a time (contract §3.1). */
const FORMAT_TEXT_TYPES: readonly string[] = [
    'formatTextBold',
    'formatTextItalic',
    'formatTextUnderline',
    'formatTextStrikethrough',
    'formatTextSubscript',
    'formatTextSuperscript',
    'formatTextSmall',
    'formatTextRtl',
    'formatTextLtr',
    'formatTextColor',
    'formatTextHighlight',
    'formatTextMono',
    'formatTextQuote',
];

export function inputIntentOf(event: InputEvent): InputIntent {
    const inputType = event.inputType;
    const answer = (
        owner: string,
        gesture: string,
        support: string,
        reason: string,
        classification: string,
    ): InputIntent => ({
        inputType,
        owner,
        gesture,
        support,
        reason,
        classification,
    });
    for (let index = 0; index < BEFORE_INPUT_TABLE.length; index += 1) {
        const row = BEFORE_INPUT_TABLE[index];
        if (row.inputType !== inputType) {
            continue;
        }
        // A data-less `insertText` is the IME candidate channel rather than an insertion of the empty string, so
        // it is reclassified as composition and refused rather than dispatched as a zero-length edit. WE-M1.4-P.4.2b
        // keeps the reclassification and moves the ownership: the composition session owns the event, and it is refused
        // only when no composition session is in progress, which is the orphan case the contract §4 names.
        if (inputType === 'insertText' && (event.data === null || event.data.length === 0)) {
            return answer(INTENT_OWNER.composition, 'composition', INTENT_SUPPORT.refused,
                'a data-less insertText is the IME candidate channel, not ordinary typing',
                INPUT_CLASSIFICATION.composition);
        }
        return answer(row.owner, row.gesture, row.support, row.reason,
            row.gesture === 'composition' ? INPUT_CLASSIFICATION.composition : INPUT_CLASSIFICATION.controlledDispatch);
    }
    if (FORMAT_TEXT_TYPES.indexOf(inputType) >= 0) {
        // Formatting is authored through the toolbar mark commands with explicit mark payloads, never through browser
        // formatting (contract §3.1). `formatTextRtl`/`formatTextLtr` additionally target a deferred mark kind.
        return answer(INTENT_OWNER.editing, 'browserFormatting', INTENT_SUPPORT.refused,
            'formatting is authored through explicit toolbar mark commands, never through browser formatting',
            INPUT_CLASSIFICATION.controlledDispatch);
    }
    // A browser selection affordance rather than a document mutation: the session owns the logical selection, so no
    // handler acts and nothing is cancelled.
    if (inputType === 'collapseSelection' || inputType === 'uncollapseSelection') {
        return answer(INTENT_OWNER.none, '', INTENT_SUPPORT.supported, '', INPUT_CLASSIFICATION.controlledDispatch);
    }
    return answer(INTENT_OWNER.editing, 'unknown', INTENT_SUPPORT.refused,
        'the inputType is outside the reviewed matrix and is refused rather than treated as an unreviewed mutation path',
        INPUT_CLASSIFICATION.unexpected);
}

/**
 * The `input` (post-facto, non-cancelable) classification (contract §3.2).
 *
 * `controlledDispatch` names the case where the session already cancelled the matching `beforeinput` and dispatched the
 * intent itself, so the `input` that follows is expected and must not be mistaken for a user mutation. `unexpected`
 * names the case where the browser mutated the projection without the session dispatching anything, which is recovered
 * by re-projecting the accepted canonical snapshot (directive §9.3).
 */
export const INPUT_CLASSIFICATION = {
    controlledDispatch: 'controlledDispatch',
    unexpected: 'unexpected',
    composition: 'composition',
} as const;
