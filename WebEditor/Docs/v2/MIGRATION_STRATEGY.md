# Migration strategy

Revision: 1.0 | Date: 2026-11-28 | Status: proposed for owner approval

1. Capture actual v1 behavior, representative JSON, HTML output and tests before changing code. Include widths/ruler behavior, lists, tables, quotes, links, images, undo and host workflow; verify against source.
2. Preserve existing editor path until v2 parity and migration gates pass. Use a host-controlled opt-in or isolated component; do not silently switch stored documents.
3. Use approved DocumentPlatform migration or shared verified fixtures. v1 remains readable; canonical v2 writer emits approved sections/pages, not transitional flat blocks. Preserve valid unique v1 IDs; use approved deterministic migration rules for missing IDs. Convert legacy CSS px to pt × 0.75; investigate v1 ruler display separately, do not infer wire units from UI.
4. Preserve source and diagnostics; failed migration must not overwrite originals. Unknown content survives no-op save and unrelated edits. Never use HTML round-trip as migration mechanism.
5. Verify semantic equivalence, reference integrity, resources and unsupported-feature reporting against real corpus. Downgrade only through explicit supported conversion with loss report; no implicit v2-to-v1 save.
6. Roll out to test hosts, then opt-in users, then default only after owner approval. Rollback means switching editor path for compatible documents or restoring retained originals; v1 cannot safely edit arbitrary v2. Keep versioned backups and document recovery steps.

M0 records actual persistence APIs, migration ownership and host compatibility risks. DP-M3 integration is required before Release A.
