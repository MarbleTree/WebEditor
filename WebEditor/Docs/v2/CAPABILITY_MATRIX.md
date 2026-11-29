# Capability matrix

Revision: 1.0 | Date: 2026-11-28 | Status: proposed for owner approval

All v2 entries are targets, not verified support. M0 records v1 evidence and updates this matrix. Distinguish representation/preservation from rendering and editing. The v1 evidence below is **historical record only**: v1 was experimental and never released, so no v1 row creates a v2 obligation (ADR-007).

| Capability | Target edit milestone | Before target |
|---|---|---|
| Core paragraphs and marks | M1–M2 | Preserve; render only supported subset |
| Nested lists/tables/images | M3 | Preserve; safe fallback |
| Styles/numbering | M4 | Preserve; do not flatten |
| Host persistence and integration | M5 | Fixtures/mocks only until integration |
| Sections/pagination/headers | M6 | Preserve; flow preview only if safe |
| Review/notes/fields/frames | M7 | Preserve; block unsafe affected edits |
| Fixed pages/positioned objects | M8 | Preserve; read-only or refuse unsupported mode |
| Extensions/opaque content | M1 preservation; M9 extension API | Inert fallback; no generic editing |
| Secure redaction | Not committed | No redaction claim without DP verification |

For each feature, maintain separate columns in repository evidence for read, preserve, render, edit, save and external format import/export; record fixture IDs, revision, result and known limitations. DOCX/ODT/PDF conversion belongs to DocumentPlatform. Report exact/normalized/preserved/lossy/dropped outcomes as defined in DJSON §14, not a blanket compatibility claim.

---

## v1 evidence recorded by WE-M0 (historical record — superseded by ADR-007)

Baseline commit `499488f9de65c04aba8a9bebae4e6628741199f9`. Contract compared: DJSON v2 **draft r0.4** (2026-11-21) — not approved, so every outcome below is provisional. Fixture set: `WebEditor/Docs/v2/fixtures/v1-corpus-r0.json` revision 0.1. Evidence detail and file:line citations are in `WE-M0-Discovery.md`.

Outcome vocabulary is DJSON §14.1: exact / normalized / preserved / lossy / dropped. "n/a" means the capability does not exist in v1. No external format (DOCX/ODT/PDF/HTML/Markdown) import or export exists in this repository, so the last column is n/a for every row; only `djson-v1` and `html` (paste) are in scope today.

| Capability | read | preserve | render | edit | save | external import/export | Fixtures | Known limitations |
|---|---|---|---|---|---|---|---|---|
| Envelope, `schema`/`version` | exact | dropped (unknown top-level fields) | n/a | n/a | exact (re-emits `we-content`/1) | n/a | FX-V1-001, FX-V1-010 | No `layoutMode`, `minor`, `settings`, `styles`, `numbering`, `resources` |
| Paragraph + text runs | exact | exact | exact | exact | exact | html paste only, `html.removed` unreported | FX-V1-001, FX-V1-002 | Empty paragraphs are produced by the DOM, not modelled explicitly |
| Marks bold/italic/underline/link | exact | exact | exact | exact | exact | n/a | FX-V1-002 | Only 4 mark types exist; link `href` sanitized at render time, not at load |
| Marks strike/color/font/fontSize/code/sub-sup | n/a | n/a | n/a | n/a | n/a | n/a | — | No v1 representation; v2→v1 export is `lossy`/`dropped` |
| Comment/revision marks | n/a | n/a | n/a | n/a | n/a | n/a | — | No review model in v1 |
| Heading (level, align, block box) | exact | exact | normalized (level clamped 1–6) | exact | exact | n/a | FX-V1-003 | r0.4 allows level 1–9; v1 emits only H1–H3; `align` vs `blockAlign` split must map to `format`/`layout` |
| List (flat items, no ids) | exact | exact | exact | exact | exact | n/a | FX-V1-004 | Items have no IDs and cannot nest; r0.4 requires `listItem` objects with IDs and `blocks` |
| Table (grid, spans, cell styles, px) | exact | exact | exact | exact | exact | n/a | FX-V1-005 | Positional parallel arrays; `isHeader` is a visual hint, not semantic |
| Code block (newline-in-text, px box) | exact | exact | exact | exact | exact | n/a | FX-V1-006 | Newlines live inside run text; r0.4 uses `lineBreak` inline nodes |
| Blockquote (presets, citation) | exact | exact | exact | exact | exact | n/a | FX-V1-007 | Citation rendered as a `<footer>` row, not a trailing paragraph |
| Image via storage attachment | exact | exact | exact (proxy path) | exact | exact | n/a | FX-V1-008 | No resource table; no `sha256`/`mediaType`; proxy route unauthenticated |
| Image via inline `data:` URI | exact | exact | exact | exact | exact | n/a | FX-V1-009 | r0.4 requires immediate conversion to an `inline` resource; v1 stores `data:` in `src` |
| Unknown block type | accepted | **dropped** | lossy (silent paragraph fallback) | n/a | **dropped** | n/a | FX-V1-010 | No `opaque`, no diagnostic; violates §12.3 and §14 |
| Unknown fields (any level) | accepted | **dropped** | n/a | n/a | **dropped** | n/a | FX-V1-010 | No `x` field in the C# model; violates §15.4 preservation requirement |
| Unknown marks | accepted | exact (converter tolerates shapes) | dropped (ignored) | n/a | exact | n/a | FX-V1-010 | Tolerance is in `DocumentMark.cs`, not in a preservation model |
| Duplicate block IDs | accepted | accepted | accepted | n/a | accepted | n/a | FX-V1-011 | No validation stage; §15.3 recovery not implemented |
| Duplicate JSON member names | accepted | accepted | n/a | n/a | accepted | n/a | FX-V1-012 | Probe shows System.Text.Json accepts them; §15.4 requires rejection |
| Invalid Unicode (unpaired surrogate) | accepted | accepted | n/a | n/a | accepted | n/a | FX-V1-012 | Probe shows acceptance; §15.4 requires rejection |
| Unsafe URLs (`//`, `\`, `javascript:`, `data:`) | accepted | accepted | partially blocked | n/a | accepted | n/a | FX-V1-013 | `javascript:`/`data:` blocked for links; **`//` and `\` relative forms pass** |
| Document width (percent/px, 75-DPI ruler) | exact | exact | exact | exact | exact | n/a | FX-V1-014 | px units everywhere; ruler coupling needs separate investigation |
| Undo/redo | n/a | n/a | n/a | **unverified** | n/a | n/a | — | `document.execCommand("undo")` only; no editor-owned history; browser behaviour unverified (no harness) |
| Selection | n/a | n/a | n/a | DOM ranges | n/a | n/a | — | No code-point offsets, no grapheme handling |
| Clipboard | n/a | n/a | n/a | `execCommand` insert | n/a | n/a | — | Client sanitizer is a second allow-list, can diverge from `HtmlSafety.cs` |
| Sections/pagination/headers/footers | n/a | n/a | n/a | n/a | n/a | n/a | — | Not representable in v1 |
| Fixed layout / positioned objects | n/a | n/a | n/a | n/a | n/a | n/a | — | Not representable in v1 |
| `importReport`/`exportReport` | n/a | n/a | n/a | n/a | n/a | n/a | — | No fidelity reporting exists; all outcomes above are WE-M0's own classification |

Reading this matrix: v1 is strong on read/edit/save of its own narrow shape and **weak on preservation** — unknown content is silently dropped, which is the single largest v2 compatibility risk found in M0.
