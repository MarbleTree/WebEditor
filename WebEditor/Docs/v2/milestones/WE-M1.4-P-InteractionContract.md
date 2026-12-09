# WE-M1.4-P — Browser interaction contract

**Status:** proposed at WE-M1.4-P.0 (2026-12-08) and **submitted for architectural review**. This is the contract the
Playground's browser interaction layer is required to satisfy; it is **not** implementation authorization for WE-M1.4-P.1
through WE-M1.4-P.4, and no behaviour described here exists yet. Nothing in this document amends an accepted WE-M1.4
contract: it consumes the accepted command vocabulary, refusal vocabulary and mapping semantics exactly as published.
**Date:** 2026-12-08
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
| B-04 | Grapheme-safe navigation is delegated to `moveCursor`; the bridge never implements segmentation. A caret landing mid-grapheme is normalized by `normalizePosition`, not by bridge arithmetic. |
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
| `playground.checkpointReadOnly` | A mutation intent at a read-only checkpoint. |
| `playground.outsideProjection` | An event outside the projection. |
| `playground.selectionOutsideProjection` | A browser selection outside the projection. |
| `playground.staleNode` | A browser selection anchored on a superseded node. |

Engine refusals are surfaced with their own codes unchanged (`transaction.*`, `selection.*`, `validation.*`, `settings.*`)
so a developer can tell whether the Playground or the engine declined an operation.

## 11. Explicitly not specified here

No undo/redo. No inverse mapping. No typing-grouping policy. No pending typing marks. No rich HTML clipboard. No full IME
composition system. No word or line segmentation of any kind. No pagination or layout-aware navigation. No table or image
authoring. No cross-container mutation expansion. No new engine command kinds.
