# WE-M1.4-P — Browser interaction contract

**Status:** **accepted** at WE-M1.4-P.0 architectural review (revision 1.1, 2026-12-08) with the amendments recorded in
§12. This is the contract the Playground's browser interaction layer is required to satisfy; acceptance of it is **not**
implementation authorization for WE-M1.4-P.2 through WE-M1.4-P.4, nor for WE-M1.5 or WE-M1.6, and no behaviour described
here exists yet at P.1 beyond the read-only posture. Nothing in this document amends an accepted WE-M1.4 contract: it
consumes the accepted command vocabulary, refusal vocabulary and mapping semantics exactly as published.
**Date:** 2026-12-08
**Revision:** 1.21 (1.0 was the P.0 proposal; 1.1 records the accepted dispositions and amendments; 1.2 records the P.1 vocabulary in §13; 1.3 records the WE-M1.4-P.1-R1 file-import and lifecycle contract in §14; 1.4 records the WE-M1.4-P.2-CP0 lifecycle and envelope contract in §15; 1.5 records the WE-M1.4-P.2b coordinate-bridge contract in §16; 1.6 rewrites normative B-04 to require exact caret validation through `resolvePosition` with refusal without relocation, as directed by WE-M1.4-P.2b-R1 §7; 1.7 records the WE-M1.4-P.2c-CP0 bridge-integrity corrections in §18; 1.8 records the WE-M1.4-P.2c selection and caret-navigation contract in §19 and promotes B-19 from proposed to normative; **1.9 records the authoritative WE-M1.4-P.2c-R1 amendments in §20, which supersede the inferred A01–A06 dispositions recorded in the implementation plan; 1.10 records the formal acceptance of P.2c and P.2c-R1 in §21 and the two interaction findings P.3 planning must carry, without changing any rule in §19 or §20; 1.11 records the WE-M1.4-P.3 interactive editing contract in §22, which resolves findings F-P3-01 and F-P3-02 and supersedes the §2 reentrancy wording, the §3.3 `Home`/`End` and `Tab` rows and the §9 open question about whether `contenteditable` is used. The §19 and §20 rules are unchanged; where §22 narrows one it says so explicitly and names the rule; **1.12 records the WE-M1.4-P.3 final architectural corrections in §23, which narrow §22.2, §22.5 and §22.6, add one code to §10's vocabulary and change no rule in §§1–21; 1.13 records the WE-M1.4-P.3 final review confirmation in §24, which narrows §23.2 and §23.3, records a requirement on future DJSON formatting interoperability and adds no code to §10's vocabulary; 1.14 records the WE-M1.4-P.3 ownership lifecycle closure in §25, which narrows §24.1 and §24.2 and adds no code to §10's vocabulary;  1.15 records the formal architectural acceptance of P.3 in §26, which changes no rule and records only the accepted governance state; 1.16 records the WE-M1.4-P.4.2a keyboard and visual-line navigation contract in §27, which supersedes the §22.3 Up/Down, word, page and visual-line row and the §22.3 `Home` / `End` deferral, adds four codes to §10's vocabulary and changes no rule in §§1–26; 1.17 records the WE-M1.4-P.4.2a-R1 Priority 1 comparison rule in §27.8, which adds no code, changes no §22.6 rule and states which of the two endpoint comparisons each caller is required to use; 1.18 records the WE-M1.4-P.4.2a-R1 Priority 2 corrections in §27.9 and §27.10 and updates §27.6, which add two browser-local codes to §10's vocabulary and one browser-local allowance to §12's inventory, change no rule in §§1–26, and leave §22.5, §22.6 and the accepted P.3 restoration architecture in force; 1.19 records the WE-M1.4-P.4.2a-R1 Priority 2 **final correction** inside §27.10, which adds the line-break character evidence to the restoration equivalence policy and adds no code, no allowance and no change to any other section; 1.20 records the WE-M1.4-P.4.2a-R1 **readback equivalence closure** inside §27.10, which supersedes that character evidence with a rendered-geometry decision and adds no code, no allowance and no change to any other section; **1.21 records the WE-M1.4-A4 formal acceptance in §24.4** — the Project Lead's review of head `a771b40942373f0eedbeeac2ea249d737fc56e63` with Linux CI run 170 (`50941503995`) green formally accepted and closed WE-M1.4-A4 and its verification closure, closing the coordinated DocumentPlatform–WebEditor Amendment A4 workstream — and adds **no interaction rule, vocabulary entry, allowance or other section change**)
**Authority:** `MarbleTree/DocumentPlatform@main` → `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`; canonical flow profile
`urn:djson:schema:v2:r0.4:profile:m1-flow`. Governing decisions: `adr/ADR-012-BrowserEditorSessionAndDOMProjection.md`
AD-P01/AD-P03/AD-P04/AD-P05; `milestones/WE-M1.4-P-Architecture.md` §5 and §11.

## 1. Terms

| Term | Definition |
|---|---|
| **intent** | A browser-observed editing request the session has classified and resolved into zero or one engine command. |
| **dispatch** | The single session-level path that calls `applyTransaction` exactly once for an intent. |
| **generation** | A session-local counter incremented when the session adopts a new snapshot. Every coordinate is bound to a generation. |
| **supported** | The event is handled and produces an intent. |
| **refused** | The event is handled, produces no command, and publishes a typed reason the developer can see. |
| **ignored** | The event is handled, produces no command, and records a reason without a user-visible refusal. |

There is no fourth category. "Silently allowed" is not a permitted classification.

## 2. Event handling order

The session installs listeners in this order and relies on it:

1. `beforeinput` — cancelable, authoritative text-intent signal.
2. `keydown` — navigation and deletion intents only.
3. `pointerdown` / `pointerup` — caret placement and mouse selection.
4. `selectionchange` — observation of browser selection, with suppression during controlled rendering and restoration.
5. `copy` / `cut` / `paste` — clipboard intents.
6. `compositionstart` / `compositionupdate` / `compositionend` — detection and refusal only.
7. Mutation observation of the projection — unexpected-mutation detection and recovery.

A **reentrancy guard** is held for the whole dispatch: while it is held, `selectionchange`, `beforeinput`, `input` and
mutation observation are classified `ignored` with reason `playground.reentrant`, so the session's own rendering and
selection restoration cannot be mistaken for user intent.

> **Superseded by §22 (F-P3-02, 2026-12-18).** Listener *installation* order is not the mechanism that prevents duplicate
> dispatch, and a guard held only for the synchronous duration of a dispatch cannot classify a delayed, duplicated or
> coalesced browser event at all — by the time such an event arrives the guard has been released. §22.2 replaces this
> paragraph with the authoritative policy: one named **primary authority** per editing intent, an explicit primary/secondary
> classification on every event that reaches a handler, and a bounded generation-qualified intent slot. The reason code
> `playground.reentrant` is unchanged and is still what a suppressed secondary event reports.

## 3. Browser event support and refusal matrix

### 3.1 `beforeinput`, by `inputType`

| `inputType` | Classification | Intent | Command | Notes |
|---|---|---|---|---|
| `insertText` | supported | insert text at caret | `insertText` | Cancel the event; dispatch; re-project. Text is taken from `event.data`, never from the DOM. |
| `insertParagraph` | supported | split paragraph | `splitBlock` | Requires a session-authored `newId` (see §7 and Architecture Q-P06). |
| `deleteContentBackward` | supported | delete backward | `deleteSelection` | Collapsed caret: the engine's selection is the unit being deleted; the session resolves the caret to a one-code-point backward selection using `moveCursor` before dispatch. |
| `deleteContentForward` | supported | delete forward | `deleteSelection` | As above, forward. |
| `deleteSoftLineBackward` / `deleteHardLineBackward` / `deleteEntireSoftLine` | refused | — | — | Line-granular deletion has no accepted single command; the session refuses with `playground.intentUnsupported` rather than synthesizing a multi-command transaction. |
| `deleteSoftLineForward` / `deleteHardLineForward` | refused | — | — | As above. |
| `deleteWordBackward` / `deleteWordForward` | refused | — | — | Word segmentation is not an engine concept; introducing it would be a competing segmentation rule (AD-P05). |
| `insertCompositionText` | refused | — | — | Composition is not implemented in this milestone; refuse and re-project (see §6). |
| `insertFromPaste` | conditional | plain-text paste intent | `insertText` | Only under the §8 clipboard policy; multiline refused. |
| `insertFromPasteAsQuotation` | refused | — | — | Would require block-structure authoring. |
| `insertLink` | refused | — | — | Link authoring is a mark command, not a browser `insertLink` intent; the toolbar path is used instead. |
| `insertRightPointingBracket` / `insertLeftPointingBracket` | refused | — | — | List authoring is not authorized. |
| `uncollapseSelection` / `collapseSelection` | ignored | — | — | Browser selection affordance; the session owns logical selection. |
| `formatText*` (`formatTextBold`, `formatTextItalic`, `formatTextUnderline`, `formatTextStrikethrough`, `formatTextSubscript`, `formatTextSuperscript`, `formatTextSmall`, `formatTextRtl`, `formatTextLtr`, `formatTextColor`, `formatTextHighlight`, `formatTextMono`, `formatTextQuote`) | refused | — | — | Formatting is authored through the toolbar mark commands with explicit mark payloads, never through browser formatting. `formatTextRtl` / `formatTextLtr` additionally target a deferred mark type (`direction`, `language`). |
| `historyUndo` / `historyRedo` | refused | — | — | Native browser history must not bypass canonical transaction authority (AD-P07). Cancel and refuse with `playground.historyUnsupported`. |
| any `inputType` not listed | refused | — | — | Unknown `inputType` values are refused with `playground.inputTypeUnknown` and recorded, so a new browser behaviour cannot become an unreviewed mutation path. |

### 3.2 `input` (post-facto, non-cancelable)

| Case | Classification | Action |
|---|---|---|
| `input` following a session-cancelled `beforeinput` | ignored | Reason `playground.controlledDispatch`; the session already dispatched. |
| `input` with `inputType` in the supported set that the session did **not** dispatch | refused | The browser mutated the projection. Treat as an unexpected DOM mutation: re-project from the owned snapshot and publish `playground.domMutationRecovered`. |
| `input` with `isComposing: true` | refused | Composition path (§6). |
| `input` while the reentrancy guard is held | ignored | Reason `playground.reentrant`. |

An `input` event is never a source of document content. It is only ever an observation.

### 3.3 `keydown`

| Key group | Classification | Intent |
|---|---|---|
| Arrow keys (with and without Shift) | supported | Caret move / selection extend via `moveCursor`, then `createSelection` / `selectRange`. |
| `Home` / `End` | supported | Container-relative caret move to the paragraph boundary, resolved through the bridge. |
| `PageUp` / `PageDown` | refused | Requires layout-aware navigation; pagination is excluded. |
| `Enter` | supported | `splitBlock` intent (equivalent to `insertParagraph`). |
| `Backspace` / `Delete` | supported | `deleteSelection` intent, matching the `beforeinput` path. |
| Printable characters | ignored | Text input is taken from `beforeinput`, **not** from `keydown` (directive: do not rely solely on keydown for text input). |
| `Ctrl`/`Meta` + arrow or line/word combinations | supported only where the plain equivalent is supported; otherwise refused | Word/line combinations inherit the §3.1 refusals. |
| `Ctrl`/`Meta` + `Z` / `Y` | refused | `playground.historyUnsupported`. |
| `Tab` | supported | `insertText` of a tab character **only** where the accepted coverage authorizes a `tab` inline; otherwise refused with `playground.markUnsupported`/`playground.intentUnsupported` per the coverage matrix. |
| `Escape` | ignored | Clears modifier tracking state only. |
| Modifier-only keys (`Shift`, `Alt`, `Control`, `Meta`, `CapsLock`) | ignored | Tracked for intent resolution only. |
| `AltGr`/`Alt` + character sequences | refused | Composition-adjacent; see §6. |

> **Two rows of this table are superseded by §22.3 (F-P3-02, 2026-12-18).** `Home` / `End` are **deferred**, not supported,
> for P.3: the row above describes the full P.2–P.4 contract, and §22.3 records that P.3 refuses them by name with
> `playground.navigationUnsupported` rather than approximating a visual-line boundary with a logical container boundary. `Tab`
> is likewise **deferred** for P.3 (§22.3): no literal tab character is inserted, because no accepted `tab` inline coverage
> exists in the Playground profile. The remaining rows stand unchanged.

### 3.4 `selectionchange`

| Case | Classification | Action |
|---|---|---|
| Fired while the reentrancy guard is held (session rendering or restoration) | ignored | Reason `playground.reentrant`. This is the required `selectionchange` suppression. |
| Fired from a genuine user drag or caret placement | supported | Resolve DOM selection → logical selection through the bridge → update session selection. |
| Fired with a DOM selection outside the projection | ignored | Reason `playground.selectionOutsideProjection`. |
| Fired with a DOM selection anchored on a stale node | refused | Reason `playground.staleNode`; re-project and restore from the session's logical selection. |

### 3.5 Pointer interaction

| Case | Classification | Intent |
|---|---|---|
| `pointerdown` inside the projection | supported | Caret placement through the bridge. |
| `pointerdown` + drag to `pointerup` inside the projection | supported | Mouse selection through the bridge, preserving anchor/focus and direction. |
| `pointerdown` on a placeholder for unsupported content | refused | Reason `playground.positionUnmappable` — a placeholder is not a caret target. |
| `pointerdown` outside the projection | ignored | Reason `playground.outsideProjection`. |
| Double- or triple-click word/line selection | refused | Word/line semantics are not engine concepts (§3.1 rationale). |

### 3.6 Clipboard

| Event | Classification | Policy |
|---|---|---|
| `copy` | supported (read-only) | The session **writes** plain text derived from the current logical selection using safe text construction. It does not write rich HTML. |
| `cut` | supported | Copy, then `deleteSelection` through the normal dispatch path. |
| `paste` | conditional | Plain-text policy in §8. Multiline paste refused. |
| `paste` of non-text or mixed MIME data | refused | Reason `playground.clipboardFormatUnsupported`. Rich HTML clipboard is excluded. |
| `beforeinput` `insertFromPaste` | conditional | Only reached when the `paste` handler allowed the intent. |

### 3.7 Composition events

| Event | Classification | Action |
|---|---|---|
| `compositionstart` | refused | Set the composition flag, cancel further text intents while set, publish `playground.compositionUnsupported`. |
| `compositionupdate` | ignored | Reason `playground.compositionActive`. |
| `compositionend` | refused | Clear the flag and **re-project from the owned snapshot**, so any DOM text the browser inserted is discarded. The document is unchanged. |
| Any `beforeinput`/`input` with `isComposing: true` | refused | Same path. |
| Any `keydown` with `isComposing: true` | ignored | Reason `playground.compositionActive`. |

A complete IME composition system is not implemented in this milestone. The requirement is that unsupported composition
**fails safely without corrupting the document**, which the re-projection path guarantees.

### 3.8 Native history and host-level mutation

| Vector | Classification | Action |
|---|---|---|
| `beforeinput` `historyUndo` / `historyRedo` | refused | `playground.historyUnsupported` (§3.1). |
| `document.execCommand` | refused-by-absence | The projection is not an editing host under the §9 controlled-input policy; any resulting DOM change is caught by mutation observation and recovered. |
| `designMode` / `contenteditable` toggling by third-party code | refused-by-absence | Mutation observation recovers by re-projection. |
| Browser back/forward navigation | out of scope | Reloads the page; the session is re-initialized from the sample or file source. No document state persists across it. |

### 3.9 Unexpected DOM mutation

| Detector | Classification | Action |
|---|---|---|
| Mutation observer on the projection root (childList, characterData, subtree, attributes) while the guard is not held | refused | Reason `playground.domMutationRecovered`; re-project from the owned snapshot and restore the session's logical selection. |
| Mutation observer firing while the guard is held | ignored | Reason `playground.reentrant`. |
| Text-node value mismatch detected at bridge resolution time | refused | Reason `playground.projectionStale`; re-project, then resolve. |
| Snapshot identity mismatch at bridge resolution time | refused | Reason `playground.snapshotStale`; no coordinate is produced. |

## 4. Intent → command mapping

The seven accepted command kinds and the browser paths that reach them. Command key lists are the accepted
`COMMAND_KEYS` vocabulary (`src/transactions/types.ts` lines 39–50) and are not extended.

| Command kind | Accepted keys | Browser paths |
|---|---|---|
| `insertText` | `kind`, `container`, `offset`, `affinity`, `text` | `beforeinput insertText`; `paste` (single-line policy); toolbar "insert". |
| `deleteSelection` | `kind`, `selection` | `beforeinput deleteContentBackward` / `deleteContentForward`; `keydown Backspace` / `Delete`; `cut`. |
| `replaceSelection` | `kind`, `selection`, `text` | Typing or paste while a non-collapsed selection exists; toolbar "replace". |
| `splitBlock` | `kind`, `container`, `offset`, `affinity`, `newId` | `beforeinput insertParagraph`; `keydown Enter`. |
| `mergeBlocks` | `kind`, `first`, `second` | `beforeinput deleteContentBackward` at offset 0 of a paragraph whose predecessor is a merge-compatible paragraph; toolbar "merge". |
| `setMarks` | `kind`, `selection`, `marks` | Toolbar mark controls only (no browser formatting path, §3.1). |
| `clearMarks` | `kind`, `selection`, `marks` | Toolbar mark controls only. |

Mark payload keys are the accepted `MARK_COMMAND_KEYS`: `type`, `style`, `double`, `href`, `title`, `target`, `value`,
`styleId`, `description`. The authorized mark kinds are the 14 accepted ones (`bold`, `italic`, `underline`, `strike`,
`subscript`, `superscript`, `code`, `smallCaps`, `allCaps`, `hidden`, `color`, `highlight`, `link`, `style`); the 11
deferred kinds (`font`, `fontSize`, `letterSpacing`, `scale`, `position`, `language`, `direction`, `comment`, `insertion`,
`deletion`, `formatChange`) are refused at the toolbar with `playground.markUnsupported` before any dispatch, so the
engine's own `transaction.markInvalid` refusal remains the backstop rather than the primary path.

## 5. Position and selection resolution contract

The bridge contract, stated as requirements. The full concern-by-concern table is Architecture §6; these are the
normative rules.

| # | Rule |
|---|---|
| B-01 | A DOM position is `(node, utf16Offset)` bound to a projection generation. Resolution returns a `DocumentPosition` or a typed failure; it never returns a clamped approximation. |
| B-02 | UTF-16 → code-point conversion is performed through an explicit per-text-node map built at render time. Surrogate pairs are the only reason the two differ, and the map is the single authority. |
| B-03 | Code-point → UTF-16 conversion (the reverse direction, used when restoring a browser selection) uses the same map. Round-tripping a resolvable position must be exact. |
| B-04 | Grapheme safety is delegated to the engine: the bridge asks `resolvePosition(snapshot, { container, offset, affinity })` whether **the exact coordinate supplied** is a caret boundary, and never performs segmentation itself. A coordinate that exists but is not a caret is **refused without relocation** — `normalizePosition` is never called in either direction, and the cluster's bounds are reported for the caller's use, never adopted. |
| B-05 | An empty paragraph resolves to `{ container, offset: 0, affinity }` in both directions and must expose a caret target in the DOM. |
| B-06 | A zero-length text run contributes logical length 0 and must not create an ambiguous offset region; it is never a distinct caret target. |
| B-07 | Adjacent runs are resolved by cumulative logical length without merging them in the model. |
| B-08 | A formatting boundary between runs is a real caret position and must not be snapped across. |
| B-09 | Each atomic inline item (`lineBreak`, `tab`, `image`, `field`, `bookmark`, `ext:`, opaque) contributes exactly 1 logical unit and exactly one DOM caret position. |
| B-10 | Canonical text never contains a newline; the projection must not introduce synthetic newline characters into text nodes, and must not rely on browser newline normalization. |
| B-11 | Anchor and focus are preserved without reordering; direction is reported as `forward \| backward \| collapsed`, matching `DocumentSelection` semantics. |
| B-12 | Affinity is carried explicitly across the bridge and is never inferred from DOM geometry. |
| B-13 | A logically collapsed selection is distinguished from a zero-width DOM selection; the session uses `collapseSelection` with an explicit `COLLAPSE_TARGET` (`DEFAULT_COLLAPSE_TARGET = focus`) rather than DOM collapse behaviour. |
| B-14 | Nested supported text containers are resolved through the accepted traversal container order; the bridge never flattens nesting. |
| B-15 | A DOM node not belonging to the current projection, or a snapshot that is not the session's owned snapshot (`isOwnedSnapshot` false), produces a typed failure and no coordinate. |
| B-16 | A coordinate resolved against generation *g* may only be dispatched while the session generation is still *g*. Otherwise the dispatch is refused with `playground.staleGeneration`. |
| B-17 | `mapPosition` / `mapSelection` are the only way a pre-command coordinate becomes a post-command coordinate. Public `MappingStepRecord` offsets are never used as positions. |
| B-18 | `MAP_POSITION_OPTION_KEYS = ['affinity']` and `MAP_SELECTION_OPTION_KEYS = ['collapse','normalize']` are the only options the bridge may pass; it must not invent bridge-specific mapping options. |

## 6. Command-specific post-transaction selection policy

For an applied result, the session maps the pre-command selection with `mapSelection` and then applies the command-specific
policy below. The policies are derived from the accepted replay rules (`src/transactions/mapping.ts` lines 404–436 and
`MAPPING_STEP_KIND.split`/`merge` at lines 344–396) — they do not redefine them, they state which mapped endpoint the
session adopts as the caret.

| Command | Adopted caret | Direction | Policy basis |
|---|---|---|---|
| `insertText` | focus at the mapped insertion end (offset advanced by the inserted length); anchor collapsed to it | collapsed | insert rule: `offset > startOffset`, or `offset === startOffset` with affinity `downstream`, advances by the inserted length. Affinity `downstream` at the insertion point is therefore required for a caret-after-typing policy. |
| `deleteSelection` | caret at the mapped start of the deleted range | collapsed | delete rule: offsets inside the deleted range collapse to `startOffset`; offsets after it shift back by the removed length. |
| `replaceSelection` | caret at `startOffset + insertedLength` with affinity `downstream` | collapsed | replace rule: an offset within the replaced range maps to `startOffset` (affinity `upstream`) or `startOffset + insertedLength` (affinity `downstream`). The typing-over-selection policy adopts the downstream endpoint. |
| `splitBlock` | caret at the start of the **tail** paragraph, affinity `downstream` | collapsed | split rule: offsets after the split point move to the tail at `offset - startOffset`; affinity `upstream` stays at the original end while `downstream` moves to the tail start. The Enter policy adopts the tail start, which is the `downstream` mapping. |
| `mergeBlocks` | caret at the join: survivor's pre-merge logical length, i.e. the retired paragraph's offsets mapped onto the survivor plus that length | collapsed | merge rule: the retired paragraph's offsets move onto the survivor at `offset + survivor pre-merge logical length` (`step.startOffset` carries that length). |
| `setMarks` | the original selection, unchanged | preserved (forward/backward kept) | mark rule: exact coordinate identity. The selection is not collapsed, so a developer can see the effect of the mark on the same range. |
| `clearMarks` | the original selection, unchanged | preserved | As above. |
| `no-change` result | the pre-command selection, unchanged | preserved | `applyTransaction` returns the origin snapshot identity with `commandsApplied: 0`; no mapping is applied and no re-projection is forced. |
| `refused` result | the pre-command selection, preserved or safely restored | preserved | No snapshot and no mapping is published. If the browser selection drifted, it is restored from the session's logical selection against the unchanged origin snapshot. |
| `unmappable` mapping outcome | no caret is adopted | unchanged | The session keeps the previous logical selection, re-projects, and publishes `playground.selectionUnmappable`. It must not snap to an unrelated valid position. |

Collapsed-selection formatting remains subject to the existing engine limitations, and **pending typing marks are not
authorized**: the session must not carry formatting state across a caret move into a subsequent insertion.

## 7. Structural identity authorship

`splitBlock` requires a `newId` satisfying `nodeIdShape` (1–64 characters from `[A-Za-z0-9_-.:]`,
`src/transactions/structuralMutation.ts` line 329) that is not already used, or the command refuses with
`transaction.identityInvalid`. The session authors it from a session-local counter validated against the current snapshot
before dispatch. The exact scheme is an open item (Architecture Q-P06) and must not collide with ids present in the loaded
document. Split and merge act on `paragraph` blocks only, under document, section, or the `blocks` of blockquote / group /
list-item / table-cell; paragraphs carrying `x`, `unknown`, numbering attachments, `listFormat` / `tableFormat` / `image`,
or non-default `ordered` / `start` / `restart` / `items` / `columns` / `rows` / `blocks` refuse with `transaction.resultInvalid`,
and the Playground must surface that refusal rather than attempt a workaround.

## 8. Plain-text clipboard policy (proposed, pending P.0 approval of its exact wording)

| Rule | Statement |
|---|---|
| C-01 | Clipboard support is **plain text only**. No rich HTML, no RTF, no serialized DJSON. |
| C-02 | `copy` writes text derived from the current logical selection, constructed safely (never from `innerHTML`). |
| C-03 | A paste whose text contains a newline is **refused** with `playground.clipboardMultilineUnsupported`. Canonical text never contains a newline (refusal fixture `refuse-text-newline.json`), so a multiline paste has no single accepted command representation, and expanding it into a multi-command transaction would silently expand the accepted mutation contract. |
| C-04 | A paste whose text is empty is a `no-change` path; the origin snapshot identity is preserved. |
| C-05 | A paste into a non-collapsed selection is a `replaceSelection` intent, not a delete followed by an insert. |
| C-06 | Pasted text is treated as untrusted content: it is inserted as literal text and is never parsed, never interpreted as markup, and never allowed to introduce marks, links or resources. |
| C-07 | Paste size is bounded by the accepted `maxInsertedCodePoints` allowance; the session does not raise it and reports `transaction.budgetExceeded` as a refusal. |

## 9. Controlled-input policy

The Playground projection is **not** an uncontrolled editing host. Under the policy chosen at review (Architecture Q-P01):

* If `contenteditable` is used, every `beforeinput` in the supported set is cancelled before the browser mutates the
  projection, and the session dispatches the corresponding command instead.
* If `contenteditable` is not used, the session supplies a synthetic caret and all text intents come from `keydown` +
  `beforeinput` observation only.
* In either case, the DOM is never read as a source of document content, and any DOM change the session did not itself
  produce is recovered by re-projection from the authoritative snapshot.

> **Resolved by §22.1 (2026-12-18).** P.3 chooses the first branch: the Playground projection becomes a **controlled**
> `contenteditable` host while editing is enabled. Native editing capability is an *input mechanism*, not document
> authority — every editor-owned mutation intent is cancelled before the browser can act, and the canonical command is
> dispatched from the observed intent instead. The second branch is not implemented and no synthetic caret exists. The
> third bullet is unchanged and is what makes recovery from a non-cancelable native mutation possible.

## 10. Refusal code vocabulary

Playground-layer codes are namespaced `playground.*` so they cannot be confused with the accepted engine vocabulary
(`TRANSACTION_CODE`, `MAPPING_STATUS`, selection-layer codes). The engine's codes are never redefined, extended or reused
by the Playground layer.

| Code | Meaning |
|---|---|
| `playground.inputTypeUnknown` | `beforeinput` with an `inputType` outside the reviewed matrix. |
| `playground.intentUnsupported` | A recognized intent with no accepted single-command representation. |
| `playground.markUnsupported` | A toolbar or browser path targeting a deferred mark kind. |
| `playground.historyUnsupported` | A native browser history operation. |
| `playground.compositionUnsupported` | IME composition detected. |
| `playground.clipboardFormatUnsupported` | Non-plain-text clipboard payload. |
| `playground.clipboardMultilineUnsupported` | Multiline paste. |
| `playground.positionUnmappable` | A DOM position with no logical equivalent (placeholder, stale node). |
| `playground.snapshotStale` | A coordinate bound to a non-owned snapshot. |
| `playground.staleGeneration` | A coordinate bound to a superseded projection generation. |
| `playground.projectionStale` | A DOM node whose content no longer matches the projection record. |
| `playground.selectionUnmappable` | `mapSelection` returned `unmappable`. |
| `playground.domMutationRecovered` | Unexpected DOM mutation repaired by re-projection. |
| `playground.reentrant` | Event suppressed by the reentrancy guard. |
| `playground.editingDisabled` | An editing intent reaching the session dispatcher while editing authorization is off (added by §23.3). |
| `playground.checkpointReadOnly` | A mutation intent at a read-only checkpoint. |
| `playground.outsideProjection` | An event outside the projection. |
| `playground.selectionOutsideProjection` | A browser selection outside the projection. |
| `playground.staleNode` | A browser selection anchored on a superseded node. |

Engine refusals are surfaced with their own codes unchanged (`transaction.*`, `selection.*`, `validation.*`, `settings.*`)
so a developer can tell whether the Playground or the engine declined an operation.

## 11. Explicitly not specified here

No undo/redo. No inverse mapping. No typing-grouping policy. No pending typing marks. No rich HTML clipboard. No full IME
composition system. No word or line segmentation of any kind. No pagination or layout-aware navigation. No table or image
authoring. No cross-container mutation integration. No new engine command kinds.

## 12. P.0 architectural disposition and normative amendments (accepted, 2026-12-08)

The architect accepted this contract and resolved the open questions that touched it. Q-P01 is resolved as controlled
`contenteditable` with an explicit supported-intent allow-list (§9 option (c)); §3.1/§3.2 behaviour is normative, and P.1
implements none of it because P.1 is read-only.

**F02 — asynchronous event suppression.** A synchronous reentrancy guard is **necessary but not sufficient**. `MutationObserver`
and `selectionchange` delivery is delayed relative to the mutation that caused it, so a guard that has already been released
when the delayed event arrives cannot suppress it. The contract therefore additionally requires:

| # | Requirement |
|---|---|
| F02.1 | **Expected-event ownership.** The session records the set of DOM mutations and selection changes it is itself about to
cause (self-mutation attribution), so a delivered event can be classified as self-generated or user-generated rather than
guarded by timing. |
| F02.2 | **Observer lifecycle.** The `MutationObserver` and the `selectionchange` listener are owned by the session, are
disconnected on disposal and on projection replacement, and are never left attached to a superseded root. |
| F02.3 | **Projection-generation check.** Every delivered event carries the projection generation it was observed against
(indirectly, through the node/root handles it names). An event naming handles from a superseded projection is dropped as
`playground.staleNode` rather than recovered. |
| F02.4 | **No recursive recovery.** A delayed self-generated event must not trigger a recovery render, and a recovery render
must not itself enqueue another recovery. |
| F02.5 | **Genuine events preserved.** Suppression must be specific: a real user event that follows a self-generated one must
still be processed. Over-suppression is a defect, not a safe default. |

Implementation of the complete policy is deferred to P.2/P.3. P.1 registers no mutation or selection listeners at all, so
F02 is a contract requirement P.1 cannot yet evidence.

**F03 — DOM coordinate semantics.** §5's `B-01`/`B-02` rows are refined as follows; these are normative from here.

| # | Rule |
|---|---|
| F03.1 | A DOM position on a **text node** is `(node, offset)` where `offset` is a **UTF-16 code-unit offset** in `0..node.length`.
A DOM position on an **element node** is `(node, offset)` where `offset` is a **child-boundary index** in `0..node.childNodes.length`
— a count of children, never a character offset. The two must never be conflated. |
| F03.2 | A logical position's `offset` is a **code-point** offset. Valid caret boundaries are **grapheme-aware**: an offset that
falls inside a grapheme cluster is not a caret boundary even when it is a valid code-point boundary. |
| F03.3 | Surrogate-pair interiors are invalid in both directions: a UTF-16 offset between a high and a low surrogate is rejected
outright (`playground.invalidPosition`), never advanced or rewound to the nearest boundary. |
| F03.4 | An **atomic inline item** contributes exactly **one logical unit** with a *before* and an *after* caret boundary and
**no editable interior**. There is no in-item caret and no in-item text offset. |
| F03.5 | **Equivalent DOM representations are permitted.** The bridge accepts any DOM projection that maps to the same logical
position; it must not require a particular node identity. Round-trip acceptance is defined by **logical round-trip equivalence**
(`DOM → logical → DOM → logical` yields the same logical position), not by DOM-node identity. |
| F03.6 | Normalization is permitted **only** within that equivalence class. An invalid position is never relocated to a different
logical offset (Q-P02). |

**F04 — single intent dispatch.** §2's event-ordering note is upgraded to an explicit **event-authority policy**:

| # | Rule |
|---|---|
| F04.1 | `beforeinput` is the **authority** for a supported mutation intent: it is cancelable, and it is where the session decides
to dispatch or refuse. `keydown` is an authority only for the navigation and deletion keys §3.3 lists, and for those keys it
`preventDefault()`s so no `beforeinput` is generated — the two paths are disjoint by construction. |
| F04.2 | **Listener registration order is not event precedence.** Any implementation must be correct under arbitrary registration
order; correctness may not depend on being first or last in the queue. |
| F04.3 | `input` (post-facto, non-cancelable) is **never** an authority for dispatch. It is only a detection signal, and a
self-attributed one is dropped per F02. |
| F04.4 | **Exactly one transaction per supported mutation intent.** A double dispatch (for example `keydown` plus a later
`beforeinput` for the same key) is a defect. |
| F04.5 | Backspace and Delete use **accepted valid caret movement** (`moveCursor` with the appropriate affinity), never arbitrary
one-code-point arithmetic. Grapheme clusters, atomic items and invalid boundaries therefore fall out of the engine's own rules.
| F04.6 | Typing a character over a **non-collapsed** selection uses `replaceSelection`, not `insertText` at one end. |
| F04.7 | `Enter` over a **non-collapsed** selection is **refused** unless a separately approved policy exists. |
| F04.8 | A tab key must not insert a literal `\t` character as a substitute for a canonical tab inline item; if no accepted command
produces the intended tab, the intent is refused with a typed reason. |

**F06 — inert links.** §6's `L-01`/`L-02` rows are superseded for the Playground milestone: links render as **inert visual
affordances**. No normal editing interaction may navigate through an authored link, so the anchor is not focusable as a navigation
target and carries no navigation behaviour. The URI scheme allow-list is retained for *presentation* classification only, and the
safe-attribute policy is reconciled in `WE-M1.4-P-RenderingCoverage.md` §6.

**Q-P03 — clipboard.** Approved for **P.3** as: single-line plain-text paste; supported copy; supported cut; when both
`text/plain` and `text/html` are present, consume `text/plain` and ignore HTML; refuse HTML-only, image, file and multiline
paste; empty paste is a no-change; paste over a supported selection uses `replaceSelection`; and the clipboard projection of
atomic and unsupported content must be **explicit** — selected content may not be silently omitted from the projection. No clipboard
mutation integration exists at P.1.

**F01 cross-reference.** §6's post-transaction selection table is read together with amendment F01 in
`WE-M1.4-P-Architecture.md` §14: when the mapped result selection is unmappable, the applied snapshot is retained, the active
selection is **cleared** rather than left origin-owned, a typed interaction diagnostic is published, and no replacement caret is
fabricated.

## 13. P.1 vocabulary record (2026-12-08)

`browser/src/codes.ts` publishes exactly the codes a read-only session can produce, and no others. The interaction codes
§10 lists for P.2/P.3 (`inputTypeUnknown`, `intentUnsupported`, `markUnsupported`, `historyUnsupported`,
`compositionUnsupported`, `clipboardFormatUnsupported`, `clipboardMultilineUnsupported`, `positionUnmappable`,
`selectionUnmappable`, `domMutationRecovered`, `reentrant`, `checkpointReadOnly`, `outsideProjection`,
`selectionOutsideProjection`, `invalidPosition`) are deliberately **absent**: a code no path can emit is dead vocabulary, and
P.1 must not imply coverage it does not have.

| Code | Emitted by | P.1 test evidence |
|---|---|---|
| `playground.snapshotStale` | A coordinate or handle bound to a snapshot the session no longer owns. | session unit test |
| `playground.staleGeneration` | An operation naming a superseded snapshot generation (F05). | session unit test |
| `playground.projectionStale` | A projection record whose DOM content no longer matches. | session unit test |
| `playground.staleNode` | A DOM handle from a superseded projection (F02.3, F03). | session unit test |
| `playground.oversizeImport` | Raw input over `maxImportBytes`, checked before any decode or parse (F07.1). | session unit test; e2e oversized-import scenario |
| `playground.oversizeProjection` | A validated document too large to project (F07.2/F07.3), refused atomically — by rollback per D-P01-07 at P.1, and by prepare-then-commit per **F03** at R1 (§14). | session unit test; e2e oversize-projection scenario |
| `playground.inspectorOverflow` | Canonical text over `maxInspectorChars`, reported rather than truncated mid-document (F07.5). | host unit test; e2e inspector scenario |
| `playground.diagnosticPayloadTruncated` | A diagnostic payload clipped to `maxDiagnosticPayloadChars` (F07.7). | diagnostics unit test |
| `playground.sessionDisposed` | Any operation after disposal. | session unit test; e2e idempotent-detach scenario |
| `playground.notAttached` | A command against a Playground module with no live session. | host unit test; e2e post-detach scenario |
| `playground.commandUnknown` | A command name the Playground does not implement. | host unit test |
| `playground.documentRefused` | A canonical-boundary refusal, carrying the engine's own classification and code alongside it. | session unit test; e2e invalid-document scenario |
| `playground.sampleRefused` | A built-in sample the canonical boundary declines. | samples unit test |

Engine refusals still surface with their own codes unchanged, so a developer can always tell whether the Playground or the
engine declined an operation.

## 14. WE-M1.4-P.1-R1 interaction record (2026-12-09)

R1 adds two things to this contract — a **file-import interaction** and a **host lifecycle** — and changes **no code**. `browser/src/codes.ts`
is byte-identical to its P.1 state: the 13 codes in §13 are still the whole vocabulary, and the P.2/P.3 codes §10 lists remain
deliberately absent. That is the evidence that R1 satisfied its corrections without introducing selection, editing, clipboard or
composition infrastructure.

### 14.1 File import (F04)

| Contract point | R1 behaviour |
|---|---|
| Selection mechanism | A real `<input type="file">` inside the Playground panel (`id="we-playground-file"`, `data-role="playground-file"`), bound by the browser layer. The textarea import and the sample controls are preserved alongside it — the file input is additive. |
| Where the bytes go | Browser-local. The Playground module reads the chosen `File` in the browser and passes the text to the same canonical session boundary a textarea import uses. There is no server-side upload and no document-sized Blazor interop payload in either direction. |
| Size enforcement | `File.size` is checked **before** the file's contents are read, against the **effective** import allowance, so an oversized pick never costs a read or a decode. A pick inside the import allowance but over the presentation allowance still reaches the canonical boundary and is refused there, with the previous document intact. |
| Cancellation and read failure | A canceled selection (no file chosen) and a failed read are both reported through existing codes and leave the document untouched. |
| Asynchronous safety | After the read completes, four guards run in order — disposed session, superseded command sequence, superseded file selection, superseded document generation — so a slow read can never replace a newer document or resurrect a disposed host. The disposal guard runs first, so a disposed session reports `sessionDisposed` rather than `notAttached`. |
| Refusal atomicity | Every refused import preserves the current snapshot identity, both generations, the projection root and every live DOM handle (F03 semantics). |

### 14.2 Host lifecycle (F05)

| Lifecycle event | Contract |
|---|---|
| Explicit detach | `detach()` is idempotent, releases the selection listener, bumps the command sequence so any in-flight asynchronous work is superseded, and revokes outstanding Blob object URLs. Commands afterwards answer `notAttached` (no live session) or `sessionDisposed`. |
| Component disposal | `PlaygroundPanel` implements `IAsyncDisposable`; `DisposeAsync` calls the module's detach **best-effort** inside a guard, because a disconnected circuit cannot be relied on for successful server interop, and then disposes the module-level host reference. |
| Host replacement | `wePlaygroundAttach` refuses a superseded attach and disposes the host it is replacing **before** swapping the module reference, so no obsolete host stays alive behind the new one. |
| Reattachment | A reattachment to a different container or with a different engine module URL registers exactly one live root; the previous root, session and projection references are released. Proven in a real browser by navigating away and back and reattaching against a distinct engine module instance. |
| Resurrection | Pending asynchronous initialization or file import cannot revive a disposed host: the disposal guard is the first post-read check, and a `MutationObserver` on the container refuses to let a disposed host repopulate its stage. |

### 14.3 Vocabulary after R1

No new code was needed: F04 reuses `notAttached`, `documentRefused`, `oversizeImport` and `sessionDisposed`, and F05 reuses
`sessionDisposed` and `notAttached`. The two new **command names** `bindFile` and `openFile` join the fixed command list the .NET
gate asserts, but a command name is not a refusal code. Diagnostic **fields** grew additively (`detailTruncated`, `omitted`,
`serializedBytes`, `responseBytes`, `charsOmitted`, `findingsOmitted`); the Razor side deserializes every command result as
`Dictionary<string, JsonElement>`, so additive JSON fields are harmless to C#, and no field was removed.

**P.2 remains unauthorized pending review of R1**, and nothing in this section authorizes a DOM-to-logical selection bridge, keyboard
editing, clipboard editing or formatting commands.

## 15. WE-M1.4-P.2-CP0 lifecycle and envelope record (2026-12-09)

CP0 closes three R1 corrections and integrates the shared browser module. It changes **no code in the interaction vocabulary**
and adds no interaction: the §5 bridge rules B-01…B-18 and the §12 amendments F02.1–F02.5 and F03.1–F03.6 remain the normative
authority for P.2 exactly as written, and `WE-M1.4-P.2-ImplementationPlan.md` is where they are applied in detail.

### 15.1 Attachment ownership refines §14.2

| Contract point | CP0 behaviour |
|---|---|
| What identifies an attachment | An **attachment token the page issues**, not the engine URL and not the container id. `wePlaygroundAttach(engineModuleUrl, containerId, attachment)` and `wePlaygroundCommand(engineModuleUrl, command, argument, attachment)` both take it. A missing or empty token is refused rather than guessed. |
| Disposal during engine import | A `detach` that lands while an attachment's engine import is in flight **invalidates that attachment**: the pending attempt's own post-import recheck turns it into a refusal, so no host, no engine root and no projection are ever published for it. This is the case R1 F05 could not express, because nothing had been published yet. |
| Container identity | The recheck immediately before publication is against the **element**, not the id: a disconnected element and a replacement element carrying the same id are both refused (`the container element is no longer in the page`). |
| Obsolete disposal | A component whose token no longer owns the host is refused with `playground.staleGeneration` and cannot release a newer component's host, whether or not that newer attachment has published yet. |
| Post-detach semantics preserved | A detach with no live host and no attachment in flight is still the `playground.notAttached` refusal R1 defined, and it disposes nothing; the `summary` command is still answerable once from the cached final state. Idempotence means "refuses without disposing twice", not "answers a second summary". |

### 15.2 Response envelope contract (C03)

| Rule | Contract |
|---|---|
| Minimum budget | `maxInteropResponseBytes` has a supported **minimum of 4 KiB**; a configuration below it is a configuration fault, so no caller can ask for an envelope whose fixed part does not fit. Default 64 KiB and ceiling 128 KiB are unchanged. |
| What is measured | The **complete published envelope** — discriminator, wrapper fields and payload — as a conservative encoded-byte estimate of the interop encoder, not exact transport framing. A short-form JSON escape occupies **two bytes**. `responseBytes` bounds the whole response under that model. |
| Refusal fields | Every variable-length refusal detail, including ones built from a caller-supplied command name, container id or sample name, is bounded by `maxDiagnosticPayloadChars` with `detailTruncated` reported. |
| Download gating | A Blob object URL is created **only** for a successful, complete canonical serialization, and the previous URL is revoked first. A failed or incomplete serialization never produces downloadable content, and canonical bytes are never truncated. |

### 15.3 Vocabulary after CP0

`browser/src/codes.ts` is unchanged: the 13 codes of §13 are still the whole vocabulary, and the P.2/P.3 codes §10 lists remain
deliberately unemittable. CP0 reuses `playground.notAttached`, `playground.staleGeneration` and `playground.sessionDisposed`, and
adds no code — with the 4 KiB minimum enforced, every published envelope's fixed part fits, so a "response overflow" code would
be dead vocabulary. Diagnostic **fields** grew additively again (`detailTruncated`); the Razor side deserializes every command
result as `Dictionary<string, JsonElement>`, so additive fields are harmless to C# and no field was removed.

**P.2 implementation remains unauthorized pending review of `WE-M1.4-P.2-ImplementationPlan.md`.** Nothing in this section
authorizes a selection bridge, a selection controller, keyboard editing, clipboard editing or contenteditable editing behaviour.

## 16. WE-M1.4-P.2b coordinate-bridge record (2026-12-10)

P.2b implements the §5 bridge rules against a live projection for the **first** time. The rules B-01…B-18 and the §12
amendments remain normative and unchanged; this section records what P.2b established, and one refinement.

### 16.1 Historical record of the B-04 refinement

B-04 as originally written said that a caret landing inside a grapheme cluster "is normalized by `normalizePosition`". P.2b (plan §9,
directive §9) established a different and stricter rule, and **revision 1.6 rewrites the normative B-04 in §5 to state that rule**; the
record below is kept because the contract's revision history must show what the rule replaced and why:

| Point | P.2b behaviour |
|---|---|
| Which published query answers caret legality | `resolvePosition(snapshot, { container, offset, affinity })` → `context.caret`, which reports whether **the exact coordinate supplied** is a caret boundary |
| Is `normalizePosition` called | **Never**, in either direction. It relocates a coordinate rather than reporting whether it may be used, and adopting a relocated coordinate is silent snapping |
| What happens to an exact code-point coordinate that exists but is not a caret | Refused as `playground.positionUnmappable` with reason `the offset is inside a grapheme cluster and is not a caret`, and the cluster's `startOffset`/`endOffset` reported as `lowerBound`/`upperBound` — visible to the caller, adopted by nothing |
| Does the equivalence-class allowance in F03.6 still apply | Yes for **affinity-resolved equivalent boundaries inside one container** (adjacent runs, wrapper boundaries, container child boundaries). A cluster boundary is a **different logical offset**, so it is outside that equivalence class and is never substituted |

### 16.2 Vocabulary after P.2b

`browser/src/codes.ts` now publishes **sixteen** codes: the thirteen of §13 plus exactly the three a real P.2b path can emit
— `playground.positionUnmappable` (a coordinate with no equivalent in the other scale: placeholder interior, atomic inline
interior, read-only projection interior, grapheme-interior caret), `playground.outsideProjection` (a node the projection did not
create, a node injected into the projected root, a disconnected current-generation node, a read-only or non-text-bearing
projection) and `playground.invalidPosition` (not a coordinate at all: non-integer, negative or out-of-range offset, missing
affinity, surrogate interior, child index beyond the projected child count). The distinctions §10 requires are preserved and
produced by real paths: **invalid** (`invalidPosition`), **unmappable** (`positionUnmappable`), **foreign** (`outsideProjection`),
**stale** (`staleNode`, `staleGeneration`, `snapshotStale`, `projectionStale`) and **disposed** (`sessionDisposed`). The P.2c and
P.3 codes §10 lists — `inputTypeUnknown`, `intentUnsupported`, `markUnsupported`, `historyUnsupported`, `compositionUnsupported`,
the two clipboard codes, `selectionUnmappable`, `selectionOutsideProjection`, `domMutationRecovered`, `reentrant`,
`checkpointReadOnly` — remain deliberately **unemitted**, because no event handler, selection controller or editing path exists
yet. Diagnostic **fields** grew additively again (`steps`, `delegatedCalls`, `limit`, `counted`, `lowerBound`, `upperBound`,
`pairStart`); the Razor side still deserializes every command result as `Dictionary<string, JsonElement>`, so additive fields
are harmless to C# and no field was removed.

### 16.3 Empty-paragraph caret affordance (CC-12)

An empty supported flow block projects one presentation-only caret affordance. It **represents logical offset zero**, carries
renderer-issued provenance of kind `affordance`, is counted in the node ledger under `caret-affordance`, is distinguishable from
authored text and authored inline items by provenance kind and `aria-hidden="true"`, never enters canonical serialization, and
never changes the canonical snapshot. It is addressable in **both** conversion directions, which is independently verified in
Node and in the served browser. No authored placeholder character is introduced and the canonical document is never repaired to
make rendering easier.

### 16.4 Ownership is provenance, not containment

A DOM node is accepted only on a **renderer-issued provenance record** bound to actual node identity, canonical container identity,
canonical occurrence or inline identity, snapshot identity and projection generation. Root containment proves nothing; DOM
attributes, class names, element names and caller-supplied metadata are never read as ownership proof. A node this session once
stamped but which belongs to a superseded projection is refused as **stale**, distinctly from a node this session never created,
and the distinction is kept without retaining the superseded projection.

### 16.5 Developer verification surface

The Playground exposes one bounded **coordinate probe** control (`probe`) that invokes bridge operations explicitly and publishes
scalars only: the resolved node's kind and DOM path, the canonical address and code-point offset, the affinity, the caret flag,
the cluster bounds, the charged steps and delegated calls, and — for a refusal — the code, machine reason, allowance limit, counted
entries and the two addressable boundaries. No DOM node, internal index or engine-owned handle crosses Blazor interop, and the
report is fitted inside `maxInteropResponseBytes`. **Native selection ownership, mouse and keyboard event integration remain P.2c
work and do not exist.**

**P.2c remains unauthorized pending review of P.2b.** Nothing in this section authorizes a selection controller, native selection
restoration, a `selectionchange` listener, pointer or keyboard handlers, `beforeinput` handling, contenteditable editing behaviour
or interactive document mutation.

## 17. WE-M1.4-P.2b-R1 coordinate-bridge corrections (2026-12-10)

R1 does not change any normative rule. It makes the implementation honour the rules §5 and §16 already stated, and it adds one
normative clarification about refusal coordinates.

| Rule | R1 clarification |
|---|---|
| B-01 / B-12 | A conversion is bounded by **one** allowance, `maxConversionSteps`, charged **before** the work it authorises. The allowance bounds browser-side conversion work only; canonical engine calls remain separately counted as `delegatedCalls` and are never described as bounded by it. |
| B-02 / B-03 | The offset map receives the **remaining** allowance from the conversion that calls it, so a zero allowance costs zero comparisons. The conversion mathematics themselves are unchanged from P.2a. |
| B-04 | Rewritten normatively in §5 (revision 1.6): exact caret validation through `resolvePosition`, refusal without relocation. |
| Refusal coordinates | A refusal's `lowerBound`/`upperBound` are **scale-tagged** by `boundScale`: `utf16-run-relative` (DOM text-node offsets within one run), `codepoint-run-relative` (the map's output space), `codepoint-container-relative` (the engine's logical and grapheme space) or `dom-child-index`. Surrogate-interior bounds are run-relative UTF-16 coordinates; grapheme-interior bounds are container-relative code points. Neither may be described as the caller's own coordinate scale unless that is established. |
| Surrogate boundaries | For a pair starting at UTF-16 offset `s`: `s` and `s + 2` are the addressable boundaries, `s + 1` is the invalid interior. |
| Staleness | `projectionStale` now also covers **projection divergence**: a stamped node that no longer sits where the index recorded it, or a text node whose content no longer matches the canonical text the index recorded. Divergence is refused, never repaired, and never reconstructed from the DOM. |
| Construction refusal | A conversion attempted before any index exists reports `positionUnmappable` with reason `coordinate-index-not-established`; once an index construction has refused, that construction's own typed refusal is preserved rather than flattened to `oversizeProjection`. |

The probe's additive diagnostic fields grew again: `boundScale`, `indexSlotEntries` and `indexPrefixEntries`. Nothing crossed
Blazor interop that did not before, and the Razor side still deserializes command results as `Dictionary<string, JsonElement>`.

**P.2c remains unauthorized.** R1 adds no selection controller, no native selection ownership or restoration, no `selectionchange`
listener, no pointer or keyboard handlers, no `beforeinput` handling, no contenteditable editing behaviour and no interactive
document mutation.

## 18. WE-M1.4-P.2c-CP0 bridge-integrity corrections (2026-12-11)

CP0 changes two integrity mechanisms and one diagnostic contract inside the accepted bridge. It authorizes no interaction
behaviour, and nothing described in this section exists until the P.2c implementation is authorized by the CP0 review.

| Rule | CP0 statement |
|---|---|
| B-04 / text integrity | Exact text integrity is **deterministic**. The projected text node's `data` is compared, length then content, against the authoritative canonical text obtained through the already-published snapshot query surface (`Snapshot.inlineContentOf`). Rolling digests are not an exact-equality proof — collisions are algebraically constructible — and are not used. No duplicate authored-text model is retained: the canonical text is read per comparison and released, and no new canonical engine API is introduced. |
| B-01 / allowance | The deterministic comparison **reserves its work before performing it** and stays inside the existing aggregate conversion allowance. The delegated canonical read is counted separately as `delegatedCalls`; the allowance is still not a bound on engine work or wall-clock latency. Coordinates are refused *unproved* when the allowance is insufficient, and the canonical snapshot is preserved on every such refusal. |
| Staleness | `projectionStale` additionally covers **structural relocation**: an owned flow container moved to a different structural parent while remaining inside the projection root, and sibling reordering the run-to-container checks do not otherwise see. Detection is by **synchronous drain** (`takeRecords()`) of a `MutationObserver` scoped to the projection root, performed before coordinate-sensitive operations and before each success return, so it does not depend on asynchronous callback delivery. **Renderer-issued provenance alone is not proof of current structural location** — a stamped node can be stamped and still be in the wrong place. Invalidation is conservative, sticky and generation-qualified; mutated DOM content is never imported into the canonical snapshot. |
| Refusal accounting | A refusal distinguishes **performed** work (`steps`, the work actually executed before the refusal) from **attempted** work (`counted`, performed work plus the reservation that was refused). Documentation may not present a conservative worst-case reservation as a measured consumption. |
| Proposed B-19 (not yet normative) | A deterministic affinity policy for ambiguous native DOM boundaries is recorded in `WE-M1.4-P.2c-ImplementationPlan.md` §3.4 — interaction intent, then legality at a container edge, otherwise refusal; never relocation. It is **proposed** and becomes normative only if the CP0 review accepts it. **Superseded at §19: the CP0 review accepted it, so B-19 is normative as of revision 1.8.** |

**Authorization at revision 1.7.** WE-M1.4-P.2c-CP0 corrections and implementation planning are authorized. The P.2c selection-controller
implementation — selection ownership, native capture and restoration, `selectionchange` handling, pointer and keyboard
handlers, the selection inspector — requires CP0 architectural acceptance and is **not** started. P.3, P.4, WE-M1.5 and
WE-M1.6 remain unauthorized.

*(Superseded by §19: the CP0 review completed at `ad80cd60afcd3205633e3c744e443023b20a5c88`, and the implementation
section below records the contract that implementation satisfies.)*

---

## 19. WE-M1.4-P.2c selection and caret-navigation contract (2026-12-12)

P.2c is authorized and implemented. This section is the normative record of the interaction behaviour that now exists
in the development Playground. It promotes **B-19** into §5's bridge rules and adds a selection rule set **S-01…S-17**.
Everything here is read-only with respect to the document: **no contenteditable editing activation, no `insertText`,
`deleteSelection` or `replaceSelection` dispatch, no paragraph split or merge, no formatting command, no clipboard
mutation, no IME editing, and no history operation exists.** This section is submitted for the P.2c architectural review.

### 19.1 B-19 — affinity at an ambiguous native boundary (normative)

| B-19 | Where a native DOM boundary admits more than one logical coordinate, affinity is resolved in this order and no other way: **(1)** interaction intent — the direction the browser's own selection reports, or the engine's own endpoint affinity when the endpoint came from an engine operation; **(2)** legality at a container edge — offset 0 in a container resolves `downstream`, an offset equal to that container's own text length or child count resolves `upstream`; **(3)** otherwise the endpoint is refused with a typed diagnostic. The bridge never relocates, clamps or normalizes an endpoint, and never infers affinity from geometry (B-12 still holds: geometry may locate a caret, it may not decide affinity). |

### 19.2 Canonical selection ownership (S-01…S-06)

| # | Rule |
|---|---|
| S-01 | The authoritative interaction selection is a **canonical logical selection** — engine `DocumentPosition` anchor and focus — qualified by the session's owned snapshot generation and the current projection generation. No competing document model and no competing selection-coordinate model exists. |
| S-02 | The controller preserves anchor, focus, selection direction, logical collapsed state, endpoint affinity, snapshot ownership and projection generation. It retains **one** selection value plus one ownership token; there is no selection history. |
| S-03 | A selection may be unavailable. When the projection has no supported addressable position, or the browser reports no selection endpoints, the controller reports unavailability. It never fabricates a caret. |
| S-04 | A selection belonging to a superseded snapshot or projection generation is dropped and reported with `playground.selectionStale`. An active selection is never retained across a snapshot or projection generation it no longer belongs to. |
| S-05 | Lifecycle: **initialization** — no selection, and no authority at all until a projection generation exists; **successful replacement** — the obsolete selection is released and the new generations are recorded; **refused replacement** — the current valid selection is preserved unchanged; **same-snapshot refresh** — the selection is re-qualified against the current projection generation; **disposal** — listeners removed and all retained state cleared. |
| S-06 | The controller belongs to the browser session, not to a DOM node. Its listeners are `selectionchange` and `keydown` on the document, and disposal removes them; a disposed session handles no event. |

### 19.3 Native selection capture (S-07…S-10)

| # | Rule |
|---|---|
| S-07 | Both endpoints are validated through the coordinate bridge before a canonical selection is published. A partial selection is never published. |
| S-08 | An endpoint the bridge cannot resolve produces a typed interaction diagnostic naming the **endpoint** and the **operation**. It is never clamped, normalized or relocated, and the retained selection is left unchanged. |
| S-09 | A browser selection that is not wholly inside the editor projection is refused as `playground.outsideProjection`. Native browser selection behaviour outside the editor is left untouched — the layer neither suppresses nor repairs it. |
| S-10 | A selection anchored on a superseded node of the current generation is refused as `playground.staleNode` **without** projection recovery. Recovery is attempted only for a mutation-detected staleness, at most once per capture, and it rebuilds the projection from the accepted canonical document — never from the mutated DOM. |

### 19.4 Native selection restoration (S-11…S-13)

| # | Rule |
|---|---|
| S-11 | The complete target selection is validated before the native selection is changed. If restoration fails, a typed interaction diagnostic is reported and no fabricated selection is published. |
| S-12 | Equivalent DOM representations of the same logical position are acceptable. DOM node identity round-trip equality is **not** required, and no test may assert it. |
| S-13 | Restoration uses `setBaseAndExtent` so backward selections survive. Asynchronous `selectionchange` events generated by restoration are owned through a **content-compared single-slot token** naming both native endpoints; a synchronous boolean guard is explicitly insufficient. A token whose generation no longer matches classifies the event `staleSelfEvents` and clears the token, so a delayed self-generated event cannot cause recursive capture, restoration or projection recovery. |

### 19.5 Keyboard caret navigation (S-14…S-17)

| # | Rule |
|---|---|
| S-14 | Navigation uses the **published engine cursor and selection surface** — `moveCursor`, `createPosition`, `createSelection`, `collapseSelection`, `getSelectionRange`, `normalizePosition` — whose semantics are grapheme-safe through the engine's own `Intl.Segmenter`, cross supported container boundaries in story order, step over an atomic occurrence as one unit, and refuse an interior grapheme offset. No second Unicode segmentation algorithm exists in the browser layer. |
| S-15 | A noncollapsed selection collapses deterministically to its **ordered end** (forward) or **ordered start** (backward) before a non-Shift arrow moves, so the caret lands one grapheme beyond the end the user was looking at. |
| S-16 | A Shift-modified arrow moves only the focus and keeps the anchor, extending or shrinking the selection without collapsing it. |
| S-17 | A key whose movement semantics the accepted engine and browser capabilities do not establish is refused by name with `playground.navigationUnsupported` and is **not** approximated with logical document offsets. Its default browser behaviour is not suppressed. No document mutation command is dispatched by any key. |

**Navigation support matrix as implemented.** Left and right arrows: supported, including across adjacent runs and across
supported flow-container boundaries the engine authorizes. Shift+Left / Shift+Right: supported, extending the focus. Any
other navigation key (`Up`, `Down`, Home, End, and every word or bidi path): **refused** with `playground.navigationUnsupported`
and a reason naming the key and the missing engine capability. Only Left and Right call `preventDefault`.

### 19.6 Vocabulary added by P.2c

| Code | Meaning | Source |
|---|---|---|
| `playground.selectionStale` | A retained canonical selection qualified by a snapshot or projection generation that is no longer current. The selection is dropped and reported unavailable; no caret is fabricated. | §19 S-04 |
| `playground.navigationUnsupported` | A navigation key whose semantics the accepted engine and browser capabilities do not establish. Refused by name rather than approximated. | §19 S-17 |

Codes already in §10 that P.2c now emits are reused unchanged: `outsideProjection`, `staleNode`, `projectionStale`,
`positionUnmappable`, `invalidPosition`, `oversizeProjection`. Engine selection-layer codes are surfaced with their own
names — `selection.cursorNotCaret` maps to `playground.positionUnmappable` with the grapheme-interior reason, and a
surrogate-interior offset stays `playground.invalidPosition` — so a developer can still tell which layer declined the
operation.

### 19.7 What P.2c still does not do

No editing activation or mutation dispatch of any kind (§19 preamble). No visual-line, vertical, bidirectional-visual or
platform word navigation (L-P2c-01 in the implementation plan). No selection or event history. No serialization of DOM
nodes, snapshots, internal indexes or engine handles through Blazor interop — the selection inspector carries scalars only.
**P.3, P.4, WE-M1.5 and WE-M1.6 remain unauthorized**, and P.2c is submitted for review rather than continued automatically.

## 20. WE-M1.4-P.2c-R1 interaction foundation corrections (2026-12-15)

The `WE-M1.4-P.2c-R1` directive is authoritative and supersedes the inferred A01–A06 dispositions that the implementation
plan had recorded from the pre-review reading of the P.2c directive. It preserves the working selection and navigation
functionality and corrects six discrepancies. The rules it amends are restated here in their **current normative form**;
§19 remains the record of what was first proposed.

| Rule | Amended by | Current form |
|---|---|---|
| B-19 | R1-05 | Affinity at an ambiguous native boundary is resolved **positionally and only positionally**: an interior position, a container start (offset 0) and an empty container resolve `downstream`; the end of a **nonempty** container resolves `upstream`. Selection direction never contributes to the decision, and engine-produced and restored affinities are preserved rather than re-derived. Equivalent native representations of one logical position must resolve to the same coordinate **and** the same affinity. `normalizePosition` is never used as a fallback and an invalid position is never silently relocated (B-12 unchanged). |
| B-05 | R1-06 | The caret target an empty paragraph must expose is a **presentation-only affordance with a non-zero box** that a real mouse click can hit. It carries no authored text, no coordinate mapping of its own, and no additional charged conversion work. |
| S-04 | R1-03 | A canonical selection is **cleared**, not merely reported, when the native selection is absent, outside the projection, straddles the projection boundary, becomes unmappable, or is invalidated. A refused navigation or document replacement may preserve the previous selection **only** while its native representation and generation remain valid. An obsolete-generation selection is never retained as active state. |
| S-05 | R1-03 | Same-snapshot refresh means: **revalidate** the previous logical selection against the current projection first; restore it only if that revalidation succeeds, otherwise clear it. |
| S-13 | R1-04 | One bounded, **content-compared** expected-selection token. A matching current-generation token may suppress redundant reconciliation; a stale token is discarded and the current native selection is then evaluated; a mismatching token is cleared before external reconciliation. Delayed, duplicated and coalesced events remain harmless. `setBaseAndExtent` is still used after both endpoints validate, and `removeAllRanges` is **not** called unconditionally. If restoration fails or throws, the resulting native selection is verified before any canonical state is published: the previous selection is retained only if it is still valid, otherwise the layer publishes selection-unavailable with a typed diagnostic. |
| S-14 | R1-05 | The engine surface the layer actually calls is `moveCursor`, `createSelection` and `collapseSelection` for navigation, with `resolvePosition` for endpoint mapping. The browser capability declaration must list only entry points that are genuinely used — `createPosition`, `normalizePosition` and `getSelectionRange` are not called and are no longer declared. |
| S-15 | R1-05 | Collapse-only semantics: with a noncollapsed selection, an unmodified **Left** collapses to the ordered start and an unmodified **Right** collapses to the ordered end, and **no additional grapheme is moved**. Shift-modified arrows then extend or reduce the focus endpoint through canonical engine navigation (S-16 unchanged). |
| S-18 | R1-05 | **New.** Keyboard interception is gated on editor ownership: the layer establishes that the session owns the caret target before intercepting a key, so a key pressed outside the editor keeps its native behaviour and is never reported as an editor navigation refusal. |

The projection-integrity corrections R1-01 and R1-02 are bridge and ADR-012 matters rather than interaction rules; they are
recorded in ADR-012 (revision 1.7) and in `WE-M1.4-P.2c-R1-Completion.md` §2, and they change no interaction vocabulary: the
refusal codes stay `projectionStale` (with reason-level distinctions), `projection-mutation-detected`, `run-text-content-diverged`,
`run-text-budget-exhausted` and `playground.navigationUnsupported`.

Deferred to P.3 by the same directive, and therefore still not specified here: formatting-toolbar selection preservation,
actual text mutation, clipboard operations and editing-specific selection restoration. Horizontal scrolling and visual
wrapping remain documented limitations (**L-P2c-06** and **L-P2c-01** in `WE-M1.4-P.2c-ImplementationPlan.md` §12).

## 21. Acceptance of P.2c and P.2c-R1, and the interaction findings P.3 planning carries (2026-12-15)

The architect **formally accepted WE-M1.4-P.2c and WE-M1.4-P.2c-R1** at repository head
`b2e1fb942173868792f3f7bfbf372c293416eb20`, with Linux CI run 105 (`49079847505`) independently confirmed successful, all
six R1 corrections accepted and TD-68 resolved. **No rule in §19 or §20 is changed by that acceptance**: the interaction
behaviour they specify is the behaviour that was accepted, and the acceptance instruction preserves its own text at
`milestones/WE-M1.4-P.2c-R1-Acceptance.md`.

Two of the four findings the acceptance carries into P.3 planning concern this contract. They are recorded as **planning
inputs**, not as amendments: implementing them now would change interaction behaviour that run 105 verified as accepted,
and P.3 is not authorized for implementation.

| # | Finding | The tension a P.3 implementation has to resolve |
|---|---|---|
| **F-P3-01** | Validate **current native selection ownership** before intercepting editing or navigation events; an existing canonical selection alone is insufficient. | S-18 gates interception on editor ownership, and `browser/src/selection.ts` `ownsCaret()` satisfies it with **either** a canonical selection of the current snapshot and projection generation **or** a native selection wholly inside the projection. The first is retained state: it does not show where the browser's caret is **now**. For read-only P.2c that is harmless, because no key mutates the document. Once P.3 intercepts `beforeinput`, `Enter`, `Backspace` or `Delete`, a stale canonical selection could suppress native behaviour the editor does not own. P.3 must therefore require the **native** endpoint check as the interception gate, and say what happens when the native selection is unreadable at handler time (L-P2c-04). |
| **F-P3-02** | Reconcile **deferred-navigation event cancellation** with the approved interaction contract. | Two mismatches stand as accepted. (a) §3.3 classifies `Home` / `End` as **supported** container-relative caret moves, while P.2c-R1 refuses every navigation key except Left and Right by name with `playground.navigationUnsupported` (L-P2c-01) — so the §3.3 matrix describes the full P.2–P.4 contract, not the P.2c subset. (b) `onKeyDown` calls `preventDefault()` for Left and Right **before** navigating, so a Left or Right that is then refused — an unmappable or grapheme-interior endpoint — still cancels the browser's own caret move, whereas S-17 states that a refused key's default behaviour is **not** suppressed. The implementation chose cancellation there so the native caret cannot desynchronize from the canonical selection; that is a deliberate accepted behaviour, not an oversight. P.3 must state the cancellation policy **per key group**, including the editing keys it intercepts, and either narrow S-17's wording or record the Left/Right exception normatively. |

The other two findings — preparation resource accounting, and the refusal to claim constant total navigation complexity —
concern bridge accounting rather than interaction rules, and are recorded in `WE-M1.4-P.2c-R1-Completion.md` §§2, 8, 9 and
15 and in `milestones/WE-M1.4-P-VerificationPlan.md` §§16.4, 16.8.

**P.3, P.4, WE-M1.5 and WE-M1.6 remain unauthorized for implementation.** This section authorizes P.3 *planning* only.
## 22. WE-M1.4-P.3 interactive editing contract (2026-12-18)

`milestones/WE-M1.4-P.3-Directive.md` authorizes P.3 implementation and resolves the two interaction findings §21 carried
forward. This section is the normative statement of the interactive behaviour the Playground browser layer implements.
**No rule in §19 or §20 is withdrawn.** Where this section narrows an older rule it says so and names it; the three places
it does are §2's reentrancy paragraph, the §3.3 `Home`/`End` and `Tab` rows, and the §9 open question, each marked in place
above.

### 22.1 Controlled editing host (Q-P01 resolved, directive §3.1)

While editing is enabled the Playground projection is a `contenteditable` host. The attribute is written to the **off-page**
session root before the bridge attaches its mutation observer, and the non-editing state is expressed as **absence** of the
attribute rather than `contenteditable="false"` — writing it on-page after attachment would record the session's own
configuration as an unexpected native mutation and invalidate the projection generation.

Native editing capability is an input mechanism, not document authority. For every editing intent the layer performs this
sequence and no other:

1. observe the browser's editing intent;
2. establish current ownership (§22.4);
3. resolve the exact canonical selection (§22.4);
4. cancel the native mutation (§22.2);
5. construct an accepted canonical command;
6. dispatch it through one session-level transaction path (§22.5);
7. adopt the accepted result;
8. re-project and restore the selection.

`document.execCommand` is not used. No edited DOM is imported as document content. No parallel document model exists.

### 22.2 Event authority and cancellation (F-P3-02, directive §2.2)

**One authoritative event path per editing intent.** Listener registration order is not a mechanism and is not relied on.
Every event that reaches a handler is classified **primary** or **secondary** for its intent before anything else happens.

| Event | Primary authority | Cancel before dispatch |
|---|---|---|
| Ordinary text insertion | `beforeinput` | yes |
| Backspace and Delete | `keydown` | yes |
| Enter | `keydown` | yes |
| Left/Right and Shift navigation | `keydown` | yes, including on a typed refusal |
| Copy, cut and paste | `copy` / `cut` / `paste` | yes |
| Formatting | explicit toolbar command | n/a — no browser event |
| Unexpected native mutation | `input` and mutation observation | cancel when cancelable |

Rules an implementation must satisfy:

| # | Rule |
|---|---|
| X-01 | An editor-owned **supported** mutation intent cancels its cancelable event before dispatching. |
| X-02 | An editor-owned **unsupported** mutation intent cancels its cancelable event too. Refusal never leaves native editing as a fallback. |
| X-03 | A non-cancelable unexpected mutation, or an `input` event the session did not itself author, is a **recovery condition** (§22.8), never a dispatch path and never a source of content. |
| X-04 | A **secondary** event for an intent already dispatched is suppressed and reported `playground.reentrant`; it cannot cause a second canonical mutation. |
| X-05 | A secondary event that is **not** recognisable as a duplicate of the last dispatched intent is treated as an unexpected native mutation and recovered (§22.8). It is never dispatched. |
| X-06 | Duplicate suppression uses a bounded **intent slot** keyed on `{gesture, dispatch epoch, snapshot generation, projection generation}` plus an explicit primary/secondary classification. The epoch is advanced by every dispatch, so a later keystroke in the same generation is recognisable as a new intent while a delayed duplicate of the previous one is not. A boolean guard held only for the synchronous duration of a dispatch is explicitly insufficient (this is what supersedes §2's paragraph). |
| X-07 | Outside the editor nothing is intercepted: unrelated keyboard, navigation and clipboard events keep native behaviour and produce no editor diagnostic. |

### 22.3 Deferred navigation and text keys (directive §5.3, §2.2)

| Key | P.3 disposition |
|---|---|
| Left / Right, Shift variants | supported through the accepted canonical navigation path; native default cancelled, **including when the navigation is then refused** |
| Up / Down, word and page navigation, visual-line movement | refused by name with `playground.navigationUnsupported` and **cancelled inside the owned editing context** |
| `Home` / `End` | **deferred for P.3** — refused by name, not approximated against a visual line |
| `Tab` | **deferred for P.3** — no literal tab character is inserted |
| Shift+Enter | **deferred** — no soft-break insertion |
| `Ctrl`/`Meta` + `Z` / `Y`, `beforeinput` `historyUndo` / `historyRedo` | refused with `playground.historyUnsupported` and cancelled |

**Narrowing of S-17 (recorded, not withdrawn).** S-17 states that a refused navigation key's default browser behaviour is
not suppressed. That remains true **outside** the owned editing context. Inside it, an editor-owned unsupported navigation
key is diagnosed **and cancelled**: allowing the native caret move would desynchronize the browser caret from the canonical
selection the layer has already established ownership of, which is the same desynchronization the Left/Right exception
§21/F-P3-02 recorded as deliberate and accepted. The scope is therefore the owning condition, not the key: the layer
carries an explicit editing-context flag, sets it when editing is enabled, and cancels only while it is set. With editing
off, the P.2c behaviour — refusal by name, native behaviour preserved — is unchanged and is still what the inherited
P.2c assertion verifies.

### 22.4 Ownership gate (F-P3-01, directive §2.1)

An existing canonical selection alone **never** establishes ownership of a keyboard or editing event. Before intercepting,
the layer must establish all of:

| # | Check | Failure |
|---|---|---|
| O-1 | A session and a current projection exist and are attached. | no interception; the event is left native |
| O-2 | The browser has a native selection and both of its endpoints are inside the current projection. | `playground.selectionOutsideProjection`; no mutation |
| O-3 | The retained canonical selection is qualified by the **current** snapshot and projection generations. | `playground.selectionStale`; no mutation |
| O-4 | The event target and current focus are owned by the editor, or are the document/body (which is not a foreign claim). | no interception; the event is left native |
| O-5 | The native endpoints resolve **exactly** to canonical positions through the accepted mapping surface. | `playground.positionUnmappable`; no mutation, no relocation |

A native selection **outside** the projection or **straddling** its boundary never authorizes a document mutation. The
P.2c-R1 rule that an outside native selection clears active canonical selection ownership is **not** weakened by anything
in P.3, including the toolbar command target (§22.6).

Establishing caret ownership resolves the native caret through the capture path, so a key press that passes the gate costs
exactly one capture. The inherited P.2c counter assertion was updated for that reason and the behaviour it guards — a
delayed self-generated `selectionchange` adding nothing further — is still verified.

### 22.5 Canonical transaction dispatch and post-transaction selection (directive §3.2, §3.3)

One session-level dispatcher consumes the published canonical engine APIs and uses exactly the seven existing command
kinds: `insertText`, `deleteSelection`, `replaceSelection`, `splitBlock`, `mergeBlocks`, `setMarks`, `clearMarks`.
`applyTransaction` is called **exactly once** for an accepted editing intent. No speculative document mutation and no
intermediate snapshot may become authoritative.

| Outcome | Required behaviour |
|---|---|
| Applied | Adopt the accepted result snapshot; advance the snapshot generation; prepare and publish the corresponding projection; map the selection through the accepted mapping APIs; restore the resulting canonical selection. |
| No-change | Preserve snapshot identity and a valid selection; do not rebuild the projection. |
| Refused | Preserve the origin snapshot; preserve the previous selection only while valid, or safely restore it; publish a bounded typed diagnostic; **never** fall back to native editing. |
| Applied, selection unmappable | Keep the applied canonical result; clear unavailable selection state; publish `playground.selectionUnmappable`; never fabricate or silently relocate a caret. |
| Applied, projection failed | Keep canonical and displayed state explicitly distinguished; publish `playground.projectionFailed`; enter a safe non-editable state until a projection recovers; do not continue editing against a stale projection; do not silently roll back an accepted canonical result. |

**Affinity is supplied inside the position, not only as an option.** The accepted mapping engine replays an insert step using
the affinity carried by the *supplied* position, and `mapPosition`'s `affinity` option labels only the returned position.
A caret captured at the end of a nonempty container resolves `upstream` under B-19, so a dispatcher that passed the
original position with an option-only affinity would leave the caret **before** the text it just inserted. The P.3 dispatcher
therefore constructs the supplied position with the §6 policy affinity for the command kind in force. This is a browser-layer
correction; the engine and its mapping rules are unchanged.

`splitBlock` carries a session-authored `newId` from a deterministic, bounded, session-local allocation (`we-p3-` plus a
monotonic identity sequence, collision-checked against the published query surface, bounded by an attempt limit). No random
or timestamp-derived authored identity exists.

### 22.6 Formatting command path and the transient command target (directive §6, §7.2)

Formatting is an **explicit toolbar command path**, not a keyboard or `beforeinput` path. For a valid noncollapsed selection
the layer applies and removes marks through `setMarks` and `clearMarks`, preserving unrelated marks, anchor, focus,
selection direction and authored text, then re-projects and restores the range. Toggle semantics are decided from **accepted
snapshot queries**, never from rendered CSS. Payload marks (`color`, `highlight`, `link`) use validated payloads inside the
existing canonical representation and the existing URI safety policy; a payload-less command may only *remove* those kinds.
Formatting over a collapsed or unavailable selection is refused with a typed code, and the dispatcher retains that refusal as
a backstop even when a toolbar control should have disabled itself.

A control that needs focus (hyperlink entry, colour selection) captures an **explicitly owned, bounded command-target
selection** on pointer-down, qualifies it by snapshot and projection generation, revalidates it immediately before dispatch,
rejects a stale or invalid target, and releases it after completion, cancellation, unrelated document replacement or disposal.
It is a transient command target, **not** a second active editor selection: the editing host never consults it, so an
unrelated keyboard event cannot consume it.

Toolbar state (`enabled`/`disabled`, `applied`, `not-applied`, `mixed`, `unavailable`) is derived from canonical selection
content under the applicable projection allowance. When inspection cannot complete within that allowance the state is
reported **`unavailable`**, which is a distinct value from `mixed`.

### 22.7 Clipboard (directive §8, §8.4)

Clipboard events are authoritative for copy, cut and paste; secondary browser events for the same intent are suppressed
under X-04. Clipboard text is constructed from **canonical document content**, never from `innerHTML` or uncontrolled DOM
selection text. Cut writes the clipboard representation successfully **before** dispatching `deleteSelection`; a failed write
means no deletion. A canonical refusal after a successful write leaves the document intact and is reported as a refusal —
clipboard and document state are **not** claimed to be externally atomic.

| Payload | Disposition |
|---|---|
| Plain text, single line | supported (`insertText` at a collapsed caret, `replaceSelection` over a selection) |
| HTML plus plain text | the plain-text representation is used |
| HTML without plain text | refused — `playground.clipboardFormatUnsupported` |
| Multiline text | refused — `playground.clipboardMultilineUnsupported` |
| Images and files | refused — `playground.clipboardFormatUnsupported` |
| Empty text | no-change, including when a noncollapsed selection exists |
| Unsupported or oversized content | typed refusal |

No clipboard HTML is parsed or injected in P.3 and pasted text is never silently truncated. Format detection, content
conversion and canonical dispatch remain logically separated so that future rich-text support can convert supported
external representations into canonical DJSON content without re-opening this contract (recorded as a high-priority product
requirement in `WE-FUNCTIONAL-PARITY.md`, not implemented here).

### 22.8 Composition, native history and unexpected DOM mutation (directive §9)

IME composition is deferred: `compositionstart` and any input path reporting `isComposing` are refused with
`playground.compositionUnsupported`, cancelable events are cancelled, and the projection is recovered from the accepted
canonical snapshot. Composition DOM text is never imported. Ordinary Unicode editing support does **not** imply full
Korean, Japanese or Chinese IME support.

Native browser formatting mutations (`formatText*` input types) and native undo/redo are refused and cancelled; undo/redo
remains WE-M1.5 scope.

Generation-wide integrity verification and continuous observation are **not** suspended because editing is enabled.
Controlled rendering remains distinguishable from unauthorized native mutation. For a non-cancelable input or an unexpected
DOM change: the DOM content is never adopted; the accepted canonical snapshot is re-projected; the selection is revalidated
before restoration and cleared if restoration is unavailable; and a bounded `playground.domMutationRecovered` diagnostic is
published. Recovery is **lazy** by design — the observer records that a mutation occurred and the recorded state is drained
at the next coordinate-sensitive operation — so a test or a user action must provoke such an operation to see the projection
return.

### 22.9 Vocabulary added by P.3

Twelve `playground.*` codes become reachable in P.3. All were already declared in §10's vocabulary; none is new to the
contract, and the engine's own codes are neither redefined nor reused.

| Code | Emitted by |
|---|---|
| `inputTypeUnknown` | a `beforeinput` whose `inputType` is outside the reviewed matrix |
| `intentUnsupported` | a recognized intent with no accepted single-command representation, including formatting over a collapsed selection |
| `markUnsupported` | a toolbar path targeting a deferred mark kind, an out-of-palette colour, or an unsafe link target |
| `historyUnsupported` | native undo/redo on either the `keydown` or the `beforeinput` path |
| `compositionUnsupported` | IME composition detection |
| `clipboardFormatUnsupported` | a clipboard payload with no plain-text representation |
| `clipboardMultilineUnsupported` | a multiline paste |
| `selectionUnmappable` | an applied result whose selection could not be mapped |
| `selectionOutsideProjection` | an outside or straddling native selection at the ownership gate |
| `domMutationRecovered` | an unexpected DOM mutation or non-cancelable native input, recovered |
| `projectionFailed` | an applied result whose projection was refused |
| `reentrant` | a secondary event for an intent already dispatched |

Codes reused unchanged from earlier milestones: `selectionStale`, `navigationUnsupported`, `positionUnmappable`,
`invalidPosition`, `outsideProjection`, `staleNode`, `projectionStale`, `oversizeProjection`.

### 22.10 What P.3 does not do

No canonical engine or upstream DJSON specification change. No rich-text clipboard import or export and no HTML-to-DJSON
converter. No pending typing marks, browser-only formatting state or hidden mark inheritance. No full IME composition.
No undo/redo or transaction history. No font family, font size or paragraph alignment authoring. No heading conversion,
list, image or table authoring. No visual-line or advanced navigation, no pagination. No incremental rendering redesign.
No production editor integration and no replacement of the v1 editor. **P.4, WE-M1.5, WE-M1.6 and M2 remain unauthorized.**

## 23. WE-M1.4-P.3 final architectural corrections (2026-12-19)

**Status:** authorized by the WE-M1.4-P.3 final architectural correction directive, revision 1.1, preserved verbatim at
`milestones/WE-M1.4-P.3-Review-Directive.md`. This section states the required behaviour for the four findings that
directive leaves open. It **narrows** §22.2, §22.5 and §22.6 and adds one code to §10's vocabulary; it changes no rule in
§§1-21, no canonical engine API, no command kind, no mark schema and no mapping rule.

### 23.1 Ownership precedes every effect of a secondary or clipboard event (F-P3-06)

§22.2 makes the shared intent slot the authority for duplicate suppression but does not say what happens when the event
carrying a secondary or clipboard-classified intent is **not** an act on the current editor interaction. Ownership is now
established on the §22.4 gate **before** the event can be cancelled, before the intent slot is consulted, and before
projection recovery can be considered. The same classification is applied on the primary, secondary and clipboard paths.

| Ownership state | Disposition |
|---|---|
| Event target outside the current projection or bound to a superseded node, **or** document focus outside the editor | **left alone entirely** — not cancelled, not diagnosed, no projection recovery, no intent slot consumed. The browser handles it as it would with no editor on the page |
| Event targeted and focused inside the editor, but its caret or native selection cannot be resolved — outside or straddling the projection, an endpoint stamped by a superseded projection, or no caret evidence | **cancelled and refused** with the ownership gate's own code (`selectionStale`, `selectionOutsideProjection`, `staleNode`, `projectionStale`). No canonical mutation is authorized, no recovery is initiated and the current intent slot is left untouched |
| Ownership fully holds | the §22.2 policy applies unchanged: a duplicate against the slot is suppressed; otherwise the intent dispatches, or a non-cancelable or unexpected native mutation is recovered |

A consequence the directive names: a delayed secondary event arriving after focus has left the editor can neither re-project
an unrelated projection nor consume the slot belonging to the current interaction. Only the existing bounded epoch-and-
generation intent slot is used; no per-event history is retained.

### 23.2 The command target has three states, not two (F-P3-07)

§22.6 requires a stale or invalid target to be rejected. The request path must additionally distinguish it from the case
in which no target was ever captured, and must **not** substitute the current selection for a stale target:

1. **No target captured** for this request — a valid current canonical selection may be used.
2. **Valid target** — revalidated against snapshot generation, projection generation, projection integrity, the exact
   selection coordinates and the target's own snapshot ownership, then used.
3. **Stale or invalid target** — the request is refused with `playground.selectionStale`; no other selection is formatted;
   the target is released and counted in `targetRejections`.

The distinction between (1) and (3) is held as **bounded session-side state only**: one command-target record per session,
written by capture and cleared by release, by document replacement and by disposal. A toolbar summary reports an
invalidated request distinctly from an ordinary request that never captured a target.

### 23.3 The dispatcher is the single enforcement point (F-P3-08)

The session-level dispatcher enforces the complete current-selection and editing-authorization contract **before**
`applyTransaction` is reached. Controller-level checks remain, but a controller check is not sufficient on its own.

The browser-local internal request contract carries the evidence the dispatcher needs:

```ts
interface TransactionRequest {
  commands: TransactionCommand[];
  gesture: 'forward' | 'backward' | 'none';
  selection: CanonicalSelection | null;
  origin: 'intent' | 'command-target';
}
```

This type is browser-local. The canonical engine and its published APIs are unchanged.

The dispatcher refuses, without touching the engine, when any of the following fails: session lifecycle (open, document
present); editing authorization — `playground.editingDisabled` when editing is off, `playground.projectionFailed` when it is
suspended; a non-empty command list; a non-null owned selection; a projection in force whose projected identity is the current
snapshot's (`playground.projectionStale`); the supplied selection's snapshot generation (`playground.snapshotStale`); the
supplied selection's projection generation (`playground.staleGeneration`); both endpoints naming the snapshot the session
owns (`playground.invalidPosition`); and the ownership attestation appropriate to `origin`. Coordinates are never normalized
or relocated, and the §22.5 command-scoped collapsed-selection backstop remains.

| `origin` | Ownership attestation |
|---|---|
| `intent` | the supplied selection must be the session's **current** canonical selection. Merely resolving at the current generations is not sufficient — `playground.selectionStale` |
| `command-target` | the request may operate without an active native selection **only** by consuming the session's own command-target record, which only `captureCommandTarget()` writes and which is consumed exactly once. The §23.2 distinction is not weakened |

### 23.4 Payload-bearing formatting is explicit, not a toggle (F-P3-09)

§22.6's toggle rule is retained for the six ordinary marks (`bold`, `italic`, `underline`, `strikethrough`, `superscript`,
`subscript`): a request removes the mark where the selection already carries it. For the three payload-bearing kinds
(`color`, `highlight`, `link`) the request is **explicit**:

| Request | Disposition |
|---|---|
| Valid payload, mark absent | `setMarks` with that payload |
| Valid payload, a different payload already present | `setMarks` replacing the value. Surrounding mixed formatting does not block it |
| Valid payload, the same value already present | `setMarks`; the engine may answer `no-change` |
| No payload — explicit removal or clear-formatting | `clearMarks` for that kind, whether or not it was present |
| Missing or invalid required payload | `playground.markUnsupported`, nothing dispatched |

Unrelated marks, anchor, focus, selection direction and authored text are preserved in every case. The canonical mark
schema, the palette and the URI safety policy are unchanged, and native `formatText*` and `insertLink` mutation paths remain
unauthorized (§22.8).

### 23.5 Vocabulary added by these corrections

One code becomes newly reachable: `playground.editingDisabled`, an editing intent reaching the dispatcher while editing
authorization is off. It is added to §10's table. No code is removed, redefined or reused from the engine's vocabulary, and
the thirteen codes §22.9 lists remain as stated.

## 24. WE-M1.4-P.3 final review confirmation (2026-12-14)

The owner's final review confirmation accepts **F-P3-06** and **F-P3-09** and asks for source-level confirmation of three
properties before final architectural closure. Two were genuine gaps and one was partial; this section records the
resulting contract, narrowing §23.2 and §23.3 and changing no rule in §§1–22. No code is added to or removed from §10's
vocabulary.

### 24.1 Retirement of a command target is not a downgrade (amends §23.2)

§23.2's three states are **`none`**, **`valid`** and **`stale`**. A target retired by an event that is not the request that
consumed it is retired as **`stale`**, not as **`none`**, for exactly the following reason: the distinction §23.2 requires
is between *this request captured nothing* and *this request's capture was invalidated*, and a document replacement is an
invalidation. So the retirement paths are split:

| Retirement | Result for the next request from that control |
|---|---|
| Completion, refusal or cancellation of the request that captured the target | `none` — the target is consumed by that request |
| Unrelated selection change, focus loss, document replacement, disposal | `stale` — the request is refused, and a different selection then in force is **not** formatted |

An unrelated native selection change was already covered, because the retained target is revalidated against snapshot
identity, both generations and endpoint ownership before use. Document replacement had to be moved onto the invalidation
path. The retained state is one transient boolean consumed by the next request; no event history is introduced.

### 24.2 A current selection the session owns is mandatory for an intent (amends §23.3)

The `intent` row of §23.3's table is strengthened: the session must have a **current canonical selection**, and it must be
the one the supplied selection carries. A request whose ownership evidence is *absent* is refused exactly as a request whose
ownership evidence *conflicts* — both `playground.selectionStale`, nothing reaching `applyTransaction`. The two refusals
carry different details so a report can tell them apart. The `command-target` row is unchanged: it remains the only route
that may operate without an active native selection, and only through the session's own independently revalidated record.

### 24.3 The dispatcher checks the projection's own verdict, not only its generation (amends §23.3)

A projection generation number is not an integrity claim. Before `applyTransaction`, the dispatcher must consult the
projection's own verdict — the browser-local equivalent of "this projection is still the one the page shows and nothing
has changed it outside this session":

| Check | Refusal |
|---|---|
| The projection has recorded a DOM mutation it has not accounted for | `playground.projectionStale` |
| The projected root is no longer in the host it was published into | `playground.projectionStale` |

The check must not consume the work a coordinate conversion would otherwise do and must not charge an allowance: it is a
verdict, not a conversion. Where an ordinary editing request resolves coordinates through the bridge first, the bridge's
own integrity check remains the first line of defence and the dispatcher's check is the backstop; a request that needs no
coordinate conversion — a formatting request operating on its retained command target — is refused only by the dispatcher,
which is why the property is proven that way.

### 24.4 A requirement on future DJSON formatting interoperability

Simultaneous foreground colour and highlighting on one text run is **not representable** in the accepted mark model: the
pinned validator refuses the pair, the rendering protection predicate treats such a run as protected, and the formatting
layer refuses a command that would create it. This section records that as a requirement on future DJSON formatting
interoperability. It authorizes no change to the canonical specification, the mark schema, the palette or the engine in
P.3, and it opens no milestone.

**Forward pointer (2026-12-20).** The requirement recorded above is now the subject of a coordinated cross-repository
proposal, `WE-M1.4-DJSON-Formatting-Interoperability-CP0.md`, which traces the restriction to its source — the r0.4
specification defines `color` and `highlight` as separate mark rows and declares mutual exclusion only for subscript and
superscript, so no precedence was ever defined; DocumentPlatform M1.2 encoded that undefined precedence as a
`validation.markConflict` **warning** whose own message concedes that "the renderer decides which wins", and WebEditor
WE-M1.4.3-CP0 amendment **C02 (AD-09)** later promoted the warning into a protection barrier because a successful mutation
must not introduce a new canonical diagnostic. The proposal identifies the three enforcement layers named here and proposes
normative **Amendment A4** to the shared specification, to be established first, implemented and verified in DocumentPlatform,
and only then adopted in WebEditor against the approved contract and shared fixtures. **Nothing in this paragraph changes
what §24.4 states:** the pair remains **not representable** in the accepted mark model, the pinned validator, the protection
predicate and the formatting refusal all remain in force, and no milestone is allocated, until architectural approval of
Amendment A4 is recorded. This section authorizes no change to the canonical specification, the mark schema, the palette or
the engine, and the proposal itself authorizes investigation and planning only.

**Adoption (2026-12-21, WE-M1.4-A4).** DocumentPlatform approved Amendment A4 and delivered it as specification revision
**r0.4.1** with the shared fixtures, so the condition this section describes no longer holds in WebEditor. The pair is now
an ordinary mark set: the pinned validator emits no finding for it, `markSetSemanticallySafe()` no longer treats a run
carrying it as warning-bearing, and `resultingSetFault()` accepts a command that creates it. The wire format is unchanged —
`schema: "djson"`, `version: 2`, the `m1-flow` profile, the JSON schema shape and the schema identifier
`urn:djson:schema:v2:r0.4:profile:m1-flow` are all exactly as they were, and no new schema or wire-format version was
introduced. Duplicate marks, the subscript/superscript error, mark payload validation, unknown-mark and extension-name
warnings, and protection for opaque, unknown, extension and revision-family content are unchanged, as is the rule that a
successful mutation must not introduce a new canonical diagnostic — it simply has no new diagnostic to avoid here. The
paragraphs above are preserved as the record of what P.3 established and of what the CP0 proposal authorized at the time.
The amended contract, its fixture provenance and its evidence are recorded in `WE-M1.4-A4-Directive.md` and
`WE-M1.4-A4-Completion.md`; **coordinated Amendment A4 acceptance across both repositories remains reserved for Project
Lead review.** *(Superseded 2026-12-22: the Project Lead's review of head `a771b40942373f0eedbeeac2ea249d737fc56e63` with Linux CI run 170 (`50941503995`) green **formally accepted and closed WE-M1.4-A4 and its verification closure**, which closes the coordinated Amendment A4 workstream across both repositories; see `WE-M1.4-A4-Completion.md` §14. No interaction rule, vocabulary entry or allowance changed, and **WE-M1.4-P.4.3 remains unauthorized without its own directive**.)*

## 25. WE-M1.4-P.3 ownership lifecycle closure (2026-12-14)

The ownership lifecycle closure directive accepts every §24 correction and asks two further properties to be stated normatively:
that *looking* at a toolbar control's state is not the same operation as *making the request that state was gathered for*, and
that a retained canonical selection is not evidence about what the browser is currently showing. This section narrows §24.1
and §24.2 and changes no rule in §§1–23. No code is added to or removed from §10's vocabulary: both properties refuse with
the existing `playground.selectionStale`.

### 25.1 Observing a command target does not consume it (amends §24.1)

§24.1 splits retirement into `none` and `stale`. That split is only useful if the operation that *reads* the state is not also
the operation that *consumes* it, because a host may redraw a toolbar as often as it likes and none of those redraws is the
request the evidence was gathered for. The contract therefore distinguishes the two operations over one retained target:

| Operation on the retained target | What it may do |
|---|---|
| The formatting request the target was captured for | Report `none` / `valid` / `stale`, consume the invalidation evidence, retire a target it judges stale, count and record |
| A toolbar-state inspection | Report the same three states and nothing else — no marker consumed, no target retired, no counter moved, no diagnostic recorded |

Any number of inspections must leave the request path exactly as it was, so the invalidated request is still refused and the
request after it is still ordinary. An inspection of an invalidated target still *reports* the invalidation, so a host can
show it; reporting is not consuming.

A retained target is also invalidated by an unrelated selection change **within the same pair of generations**. The generation
pair and the snapshot identity behind the coordinates cannot see that, so the target must be compared with the session's
current canonical selection **exactly** — both generations, collapsed state, direction, and for each endpoint the offset, the
affinity and the container address. A target that is not the selection the session currently owns is `stale`, and retiring it
must set the invalidation evidence rather than clear it, so that repeated inspection keeps reporting the invalidation.

The converse is part of the same rule: a **null** current canonical selection is not an unrelated selection change. It is the
native selection having been collapsed or discarded by the control taking focus — the transition a command target exists to
survive — and it must not invalidate the target.

### 25.2 Retention is generation qualification, not native qualification (amends §24.2)

§24.2 requires an intent to carry the session's current canonical selection. "Current" there is qualified by snapshot and
projection generation, which does not by itself describe the browser: between a native selection being removed, moved outside
the editor or replaced by another selection and the `selectionchange` event for that change being delivered, the retained
selection still reads as current and still matches the request. The `intent` row of §23.3's table is therefore strengthened:
before `applyTransaction`, the dispatcher must also prove that the browser's current selection, **re-derived at the generations
now in force**, equals the selection the request carries.

The re-derivation must use the capabilities the contract already publishes and nothing else: the read-site qualification
(§5), the caret ownership gate on **both** endpoints, the bridge's exact coordinate conversion with the caller's affinity, and
the engine's own selection construction, so both sides of the comparison are normalized the same way. It must be a **read**:
nothing retained, cleared, counted or recorded, and the capture ledger and ownership token untouched — so the check can be
repeated and cannot itself invalidate what it checks. A re-derivation that fails for any reason (no projection, no native
selection, a stale or foreign endpoint, an unmappable position) is a refusal, not a fallback: no position is normalized,
snapped or relocated.

The `command-target` row is unchanged and remains the sole exception: it is the independently attested route, revalidated
against the session's own consumed record rather than against the browser's selection, and the native proof must not be
applied to it.

## 26. P.3 architectural acceptance — accepted governance state

The owner accepted the P.3 implementation and its subsequent corrections at repository head
`9c349547c3b8ffa67baba07a5488a5a8edbba7d2` on Linux CI run **121 (`49442362391`)**, with the implementation closure at
`f9ad12fc9897076d128511615621841f0722d575`. All ten review findings **F-P3-01 … F-P3-10** are closed and **no further
corrective milestone is required**.

**No interaction contract changes.** §§1–25 stand exactly as written: the secondary event ownership contract, the command-target
lifecycle contract including non-consuming toolbar-state inspection and same-generation supersession, the central transaction
validation contract including projection-integrity verification and synchronous native-selection proof, and the payload-bearing
formatting contract are **accepted as specified**. The §24.3 requirement that a future milestone define the interoperability of
simultaneous foreground colour and highlighting remains open and unmet.

**Architectural acceptance is not product acceptance.** The owner's usability verification of the Playground remains pending;
**P.4, WE-M1.5, WE-M1.6 and M2 remain unauthorized** until that verification and the next implementation directive are issued.

## 27. WE-M1.4-P.4.2a keyboard and visual-line navigation contract (2026-12-16)

`milestones/WE-M1.4-P.4.2a-Directive.md` authorizes navigation in the shared browser editing layer only. The full normative
statement, including the browser-API evaluation and the word-boundary policy, is `milestones/WE-M1.4-P.4.2a-NavigationContract.md`;
this section records what changes **inside the interaction contract** and nothing else.

**No rule in §§1–26 is withdrawn.** Two rows of §22.3's cancellation table are superseded in place, and both were already
*owned and cancelled* rather than passed through, so the event-ownership rules they depend on are unchanged:

| §22.3 row | Superseded by this section |
|---|---|
| "Up / Down, word and page navigation, visual-line movement — refused by name" | Up/Down, word and visual-line movement are **supported**; `PageUp`/`PageDown` and `Ctrl`+Up/Down remain **refused by name** as `pageNavigation` |
| "`Home` / `End` — deferred for P.3, refused by name" | **supported** as visual-line boundaries (§27.3 below); the P.3 refusal of a *logical container* approximation stands unchanged as history |

### 27.1 Navigation is not mutation (normative)

A navigation may change the canonical selection, the native selection, bounded browser-local navigation state, scroll position
and bounded diagnostics. It **must not** call `applyTransaction`, create a snapshot, increment a snapshot or projection
generation, rebuild a projection, create history or modify authored DOM content. Every case asserts serialized canonical bytes,
snapshot identity and generation, projection identity and generation, authored DOM text and the transaction invocation count
unchanged. This is a new obligation on any future navigation-capable layer, not a P.3 relaxation.

### 27.2 Destination authority

The §5 read-site qualification, the caret ownership gate on **both** endpoints, the bridge's exact coordinate conversion with
the caller's affinity and the engine's own selection construction remain the only route from a browser observation to a
canonical coordinate. A hit-test result, a line box or a segmentation boundary is a **candidate** and nothing more; a candidate
the bridge refuses is discarded, never clamped, snapped or normalized. **No native selection navigation facility may act as an
authority**: the browser's `Selection` is only ever written by the selection controller after validation.

### 27.3 Cancellation policy for the navigation key group, as amended

| Input | Disposition |
|---|---|
| Left / Right and Shift variants | unchanged P.3 behaviour, including its documented limitations and its accepted cancel-then-refuse exception |
| Up / Down, Home / End, Ctrl+Left/Right, Ctrl+Home/End and every Shift variant | **supported**; native default cancelled, and cancelled **also when the navigation is then refused** |
| `PageUp` / `PageDown`, `Ctrl`/`Meta` + Up/Down | refused by name with `playground.navigationUnsupported` and cancelled |
| `Alt` + any navigation key | refused by name as composition-adjacent |
| Any key outside the editor's owned context | untouched (§22.1 and §24 unchanged) |

### 27.4 Vocabulary added to §10

`playground.navigationCapabilityUnavailable`, `playground.navigationLineUnavailable`, `playground.navigationBudgetExceeded`,
`playground.navigationBoundaryUnresolved`. The pre-existing `selectionStale`, `outsideProjection`, `positionUnmappable`,
`snapshotStale`, `projectionStale`, `staleNode` and `navigationUnsupported` codes are reused, not redefined.

### 27.5 Selection semantics navigation must obey

- **Collapsed:** the destination becomes both anchor and focus; the result stays collapsed.
- **Noncollapsed, unshifted:** the reference endpoint is the current **focus**; the collapse and the move are **one** operation,
  never a collapse followed by an independent movement.
- **Shift:** the canonical anchor is preserved, only the focus moves, and the pair is re-created through the engine so direction,
  extension, reduction, anchor crossing and reversal are recomputed rather than inferred. The native write is `setBaseAndExtent`
  in anchor/focus order; a selection is never rebuilt from an unordered DOM Range.
- **Restoration failure:** the previous selection survives only while independently valid; otherwise the selection is reported
  unavailable. No caret is fabricated and nothing is relocated (§25.1 and R1-04 unchanged).
- **No-change is a third outcome**, distinct from both moved and refused: at a line or document boundary the selection is left
  exactly as it was and **no native write is made**, so a key that moved nothing cannot provoke a delayed `selectionchange`.

### 27.6 Resource accounting

Five browser-local allowances joined §12's inventory at P.4.2a — `maxNavigationGeometryQueries` 96/1 024, `maxNavigationCandidates` 48/512, `maxNavigationTextChars` 8 192/65 536, `maxNavigationTraversal` 4 096/65 536, `maxNavigationScrollQueries` 2/32. **WE-M1.4-P.4.2a-R1 Priority 2 adds a sixth**, `maxNavigationLineGroupComparisons` **8 192/131 072**, for the vertical-overlap comparisons performed while grouping rendered rects into visual lines; its bound is derived as twice `maxNavigationTraversal` rather than chosen. **No existing engine, bridge or navigation allowance was widened** — the corrected accounting charges *more* work against the same values.

**Normative additions by Priority 2.** Every gate is charged **before** the work it bounds; an operation may not perform one further expensive step and only then report overflow. Exhaustion is a typed refusal that preserves canonical content and leaves the selection valid or explicitly unavailable, and it must be classified as itself: structural traversal exhaustion is never a successful document-boundary navigation, word-traversal exhaustion is never reported as `Intl.Segmenter` being unavailable, and candidate exhaustion is never disguised as ordinary line unavailability. The diagnostic names the exhausted resource, and the counters reflect work actually performed.

### 27.7 Accepted limitations carried forward

macOS modifier behaviour is classified identically to Windows Ctrl but **not verified**; segmentation is locale-dependent because
the segmenter's locale is the runtime default; table-specific keyboard navigation, bidirectional and vertical-writing visual
navigation, Page Up/Down and comprehensive horizontal scrolling remain out of scope. None of these is presented as supported.

### 27.8 Endpoint comparison: two questions, two predicates (added by WE-M1.4-P.4.2a-R1 Priority 1)

§22.6's rule that coordinates are compared **exactly** stays in force for the question it answers. Navigation state invalidation
asks a different question, and answering it with the exact comparison is a defect.

| Question | Required comparison | Caller |
|---|---|---|
| Does a request claim the selection this layer holds? | exact: offset, **affinity**, `container.snapshotId` and every path step | the session dispatcher, unchanged from §22.6 |
| Did the caret move? | caret identity: `container.snapshotId`, each path step and offset — **affinity excluded** | the selection controller's capture, deciding whether a vertical navigation sequence and its preferred horizontal position are still in force |

**Why.** `DocumentPosition.affinity` records which side of a boundary the coordinate bridge placed the caret on, and one caret
can legitimately be reported with either value: the layer's own write uses the affinity its hit test asked for, and re-reading
the browser's caret at the same boundary answers with the other. An exact comparison therefore reports a movement that did not
happen, ends a valid sequence, and lets the aim be retaken from clamped line geometry — a shorter line's endpoint — rather
than from the user's aim.

**Normative requirements.**

1. A capture that names a caret **elsewhere** than the retained one ends the vertical navigation sequence and releases its
   preferred horizontal position **synchronously**, without waiting for a further event.
2. A capture that names the **same** caret is not a movement and may not reset a sequence in force — this covers the recapture
   an owned navigation key performs, and the delayed, duplicated or coalesced `selectionchange` for a write this layer already
   token-qualified.
3. A horizontal caret movement this layer establishes itself (logical Left/Right) releases the sequence at the publish that
   established it, not through the selection event that write provokes.
4. Neither predicate may be substituted for the other's question. No delay, debounce or timing-dependent comparison is
   authorized as a substitute for either rule.

**Stated consequence.** A caret differing from the retained one **only** in affinity at a hard break is the same caret for
navigation purposes; it is the same canonical position, so the only effect is that a vertical sequence continues. The
dispatcher still refuses such a request under §22.6.

### 27.9 Destination membership (added by WE-M1.4-P.4.2a-R1 Priority 2, F-P42a-01)

§27.2 established that a hit-test result is a **candidate** and that the bridge is the only route to a canonical coordinate.
Priority 2 closes the gap that remained after that: **a bridge-valid coordinate is not automatically a valid destination for
the operation that was asked for.**

**Normative rule.** Every successful visual navigation destination must satisfy both conditions, proved independently:

1. canonical coordinate validity through the bridge and the ownership gate; and
2. membership in the **intended target visual line** and in the structural context that line lives in.

Membership is validated **independently of the hit-test result** — the hit test selects candidates, it never authorizes
destinations — and applies to primary, alternative and fallback candidates, to shorter-line endpoint resolution, and to Up/Down,
Shift+Up/Shift+Down, visual Home/End and Shift+Home/Shift+End. It must account for wrapped paragraphs, explicit line breaks,
empty paragraphs, multiple formatting runs, variable font sizes and line heights, inline atoms, subpixel geometry and the
existing soft-wrap boundary disambiguation, using the existing browser-local geometry and coordinate-bridge architecture.
**No second canonical coordinate model is introduced.**

**Unknown source line.** When the current caret cannot be associated with a valid source visual line, the operation refuses
with `navigationSourceLineUnavailable`. It must not select an arbitrary first or last line, must preserve the existing selection
only when it is independently valid, and must not allow uncontrolled native navigation as a fallback for an owned editing intent.

**Measurement basis.** Membership is proved from the box of **the character the caret's affinity points at** — upstream →
`[off-1, off)`, downstream → `[off, off+1)` — not from the caret's own box. A collapsed caret `Range` at a soft wrap publishes
two rects in Chromium and exactly one in Firefox, and the Firefox rect belongs to the **line above at that line's right edge
whatever the affinity is**, so the caret's box cannot say which line a wrapped caret begins. The line-band test itself stays
strict; relaxing it by affinity accepts genuinely wrong-line answers and is not authorized.

### 27.10 Native selection publication is verified by readback (added by WE-M1.4-P.4.2a-R1 Priority 2, F-P42a-05)

§22.5's post-transaction selection rule and the accepted P.3 restoration architecture stay in force. What Priority 2 adds is
that **validating proposed canonical endpoints before a native write does not prove the browser established them.**

**Normative sequence for every native selection write on the navigation publication path** — `restore()`, `adopt()` and
`publishNavigation()` all route through it:

1. validate the proposed canonical anchor and focus;
2. resolve both endpoints through the current coordinate bridge;
3. confirm current ownership, projection integrity and both generations;
4. perform the native selection write;
5. **independently read** the resulting native selection;
6. validate both resulting endpoints;
7. verify that the native result represents the intended selection;
8. publish the authoritative canonical selection **only** after successful verification.

There is **no second native selection authority and no second active canonical selection.**

**Equivalence policy for restoration verification, stated precisely.** Verification accepts a *different DOM node* when the
bridge resolves it to the same canonical endpoint, because the renderer legitimately re-creates projected nodes. It accepts a
*different affinity* when the caret identity is the same and the endpoint is the same DOM boundary. It **refuses** a different
block at the same logical offset, and refuses a reversed direction. The §27.8 distinction is preserved without exception:
**exact canonical endpoint comparison** remains the rule for request validation, and the affinity-insensitive **caret-identity
comparison** remains confined to navigation-state invalidation. An unrestricted affinity-insensitive comparison must not be
applied to canonical request validation, and a genuinely different visual-line position is never equivalent merely because its
logical offset matches.

**Visual-line evidence at a line break (revised by the WE-M1.4-P.4.2a-R1 readback equivalence closure, F-P42a-05).** Container-and-offset
equivalence alone is **not** sufficient at a line break: the coordinate bridge maps both DOM spellings of a caret at a break to
the **same container and the same offset**, so a caret the browser established on the **other side of the break** would otherwise
verify as the intended one — in a wrapped paragraph that is a demonstrably different visual line, published as authoritative.
The first correction to that compared **the character each caret's affinity points at** (upstream against downstream) and refused
when those characters differed; that substitution is **unsound**, because different adjacent characters do not establish that a
line break exists. Two boundaries naming one canonical position arise both at a soft wrap, where they really are two visual lines
and **must be refused**, and at a formatting-run boundary inside one line, where the browser is free to normalise the caret without
it moving and **must be accepted**. Only rendered geometry separates them, so this contract requires the decision to be taken from
**the navigation layer's own bounded caret-box probe**: measure one caret box per boundary and apply the **same vertical-overlap
test the navigator uses to group a block's rendered rects into lines**, under each caret's own affinity.
The verdicts are: `same-line` → equivalent; `different-lines` → **refused**; a host that reports no caret box at all → **undecided**,
and the accepted P.3 representation policy above stands unchanged; an allowance that closes before the probe can decide → a
**typed resource exhaustion** naming `maxNavigationGeometryQueries` and the work performed, never a visual mismatch. The probe
reuses the existing `maxNavigationGeometryQueries` allowance and costs **at most two geometry queries** however many lines the
paragraph has — **no new allowance is introduced** — and an element edge is measured like any other boundary rather than
blanket-accepted. Affinity alone remains never grounds for refusal. The rule is applied **only** to restoration verification —
request validation keeps the exact canonical endpoint comparison of §27.8, and navigation-state invalidation keeps the caret-identity
comparison — so no unrestricted affinity-insensitive comparison is introduced anywhere in this contract.

**Failure handling.** When native restoration fails: the unverified proposed selection is **not** published; the previous
selection is preserved only if it remains independently valid, otherwise the authoritative selection is cleared; navigation
state is released or invalidated as required; a typed failure is returned; the canonical document and the projection are
preserved; and **no document transaction is initiated**. Restoration retries are not authorized at all, so none can be unbounded.

**Stage diagnostics are part of the contract.** A resolved candidate is not a successfully published navigation result. The
publication stage is reported as `candidate` / `validated` / `written` / `readback` / `published` / `restore-failed`, the failure
reason is prefixed `write:` or `readback:`, and the counters `nativeWrites`, `nativeReadbacks` and `readbackMismatches`
distinguish candidate resolution, candidate validation, the native write, readback verification, successful publication and
restoration failure; `readbackLineChecks` and `readbackGeometryQueries` report the visual-line probe's **performed** work, so
the counters of a refused operation exclude any measurement that was never issued.

