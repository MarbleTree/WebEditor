# Capability matrix

Revision: 1.0 | Date: 2026-11-28 | Status: proposed for owner approval

All v2 entries are targets, not verified support. M0 records v1 evidence and updates this matrix. Distinguish representation/preservation from rendering and editing.

| Capability | Target edit milestone | Before target |
|---|---|---|
| Core paragraphs and marks | M1–M2 | Preserve; render only supported subset |
| Nested lists/tables/images | M3 | Preserve; safe fallback |
| Styles/numbering | M4 | Preserve; do not flatten |
| Host persistence and v1 migration | M5 | Fixtures/mocks only until integration |
| Sections/pagination/headers | M6 | Preserve; flow preview only if safe |
| Review/notes/fields/frames | M7 | Preserve; block unsafe affected edits |
| Fixed pages/positioned objects | M8 | Preserve; read-only or refuse unsupported mode |
| Extensions/opaque content | M1 preservation; M9 extension API | Inert fallback; no generic editing |
| Secure redaction | Not committed | No redaction claim without DP verification |

For each feature, maintain separate columns in repository evidence for read, preserve, render, edit, save and external format import/export; record fixture IDs, revision, result and known limitations. DOCX/ODT/PDF conversion belongs to DocumentPlatform. Report exact/normalized/preserved/lossy/dropped outcomes as defined in DJSON §14, not a blanket compatibility claim.
