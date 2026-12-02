# WE-M1.2-R1 reference coverage matrix (finding M12-F05)

Revision: 1.0 | Date: 2026-12-14 | Scope: WE-M1.2-R1 audit of the reference collector
Authority for reference positions: `MarbleTree/DocumentPlatform@main` → `78975aabd08a42ba13f0040e03e40c9b61fbcd0d`,
file `validation/validator.ts` as vendored in `WebEditor/EditorEngine/src/validation/validator.ts`.

This is an **audit artifact**, not a specification. It records where the pinned upstream contract says a
reference may live, whether `WebEditor/EditorEngine/src/references/reference-index.ts` collects that position,
and which test exercises it. No row below proposes an upstream change.

## 1. Method

1. The pinned validator is the authority for reference positions: every place it resolves a name against a
   registry (`context.<registry>Ids.has(...)`) or refuses a name that is not declared
   (`validation.dangling-reference`, `validation.resourceKindMismatch`, `validation.styleKindMismatch`,
   `validation.numberingInstanceMismatch`) is a contract-defined reference position.
2. Each such position was looked up in the collector. A position the validator checks and the collector does
   not enumerate is a **confirmed omission**.
3. A position the collector enumerates but the contract never resolves is **not applicable** unless the
   contract defines it; nothing was inferred for arbitrary extension payloads or unknown property bags.
4. Reachability was then measured against the pinned validator's evaluation order
   (`settings` → `numbering` → `numberingInstances` → `resources` → `styles` → content), because a position
   whose registry has not been populated yet cannot be accepted.

Twelve positions were confirmed omissions; all twelve are implemented in WE-M1.2-R1.

## 2. The matrix

Legend for **Status**: `covered` = collected at WE-M1.2 and exercised; `added` = confirmed omission, collected
in WE-M1.2-R1; `added / unreachable` = collected in WE-M1.2-R1, but the pinned validator refuses the position
before the registry it names is populated, so no accepted document can carry it; `n/a` = not a reference.

### 2.1 Structural positions (reached by the snapshot traversal)

| # | Field | Description | Source location | Reference role | Target namespace | Contract source | Implementation | Test coverage | Status |
|---|---|---|---|---|---|---|---|---|---|
| S1 | `block.styleId` | the style a block applies | `sections[].blocks[]` | `styleId` | `styles` | `validator.ts` `validateBlock` (`context.styleIds`, kind rule) | collected, `expectKind` mirrors the block-kind rule | `tests/registry-references.test.ts`, `tests/fixtures-conformance.test.ts` | covered |
| S2 | `block.numberingId` | the numbering a list uses | `sections[].blocks[]` (list) | `numberingId` | `numbering` | `validateBlock` (`context.numberingIds`) | collected | `tests/registry-references.test.ts` | covered |
| S3 | `block.numberingInstanceId` | the instance a list resolves through | `sections[].blocks[]` (list) | `numberingInstanceId` | `numberingInstances` | `validateBlock` (`context.numberingInstanceIds`) | collected | `tests/registry-references.test.ts` | covered |
| S4 | `block.format.numbering.numberingId` | numbering named by a block's own format | `sections[].blocks[].format` | `format.numbering.numberingId` | `numbering` | `validateBlock` refuses the field: `validation.numberingFieldMisplaced` ("belongs to a style, not a block") | collected defensively | `tests/r1-reference-coverage.test.ts` (negative) | added / unreachable |
| S5 | `image.resourceId` | the resource an inline or block image displays | inline node, image block | `image.resourceId` | `resources` | `validateImage` (`context.resourceIds`, image kind) | collected, `expectKind: image` | `tests/registry-references.test.ts` | covered |
| S6 | `mark.styleId` | the character style an inline mark applies | inline node `marks[]` | `styleId` | `styles` | `markPayload` (`context.styleIds`, `context.characterStyleIds`) | collected, `expectKind: character` | `tests/registry-references.test.ts` | covered |
| S7 | `x[].resourceId` | the file resource an extension payload names, on any traversed node | `document.x`, `sections[].x`, `blocks[].x`, inline `x`, `marks[].x`, list items, rows, cells, columns | `x.resourceId` | `resources` | `validateExtensionPayload` (`context.resourceIds`, file kind) | collected, `expectKind: file` | `tests/r1-reference-coverage.test.ts` (positive at the document root, negative on a non-file kind) | covered |
| S8 | `inline.noteId` | ownership marker on an inline node | inline node | - | - | `validator.ts` treats it as ownership, never as a registry name | not collected | `tests/r1-reference-coverage.test.ts` (no spurious edge) | n/a |
| S9 | `resource.source.storageId` | a host storage handle | `resources[].source` | - | - | host integration concern, not a DJSON registry name | not collected | `tests/preservation.test.ts` (opaque preservation) | n/a |
| S10 | `mark.href`, `mark.target`, `block.link.href`, `resource.source.href` | URLs | marks, blocks, resources | - | - | `linkSchemeInvalid` validates a scheme; nothing resolves a URL to a registry | not collected (never fetched) | `tests/registry-references.test.ts` (no fetching) | n/a |
| S11 | `extension.xml`, `extension.json`, `extension.modelHash` | opaque payload data | any `x[]` payload | - | - | contract keeps these opaque; `capabilityDeferred` only | not interpreted | `tests/r1-reference-coverage.test.ts` (opaque payload contributes no edge) | n/a |

### 2.2 Registry-entry positions (reached through the typed registry surface)

| # | Field | Description | Source location | Reference role | Target namespace | Contract source | Implementation | Test coverage | Status |
|---|---|---|---|---|---|---|---|---|---|
| R1 | `styles.items[k].basedOn` | inherited-from style | `styles.items` | `basedOn` | `styles` | `validateStyleReferences` (`context.styleIds`, kind) | collected, `expectKind` = entry type | `tests/registry-references.test.ts` | covered |
| R2 | `styles.items[k].next` | following style | `styles.items` | `next` | `styles` | `validateStyleReferences` (`paragraph` kind) | collected | `tests/registry-references.test.ts` | covered |
| R3 | `styles.items[k].link` | paired style | `styles.items` | `link` | `styles` | `validateStyleReferences` (character/paragraph pairing) | collected, `linkKindForStyle` | `tests/registry-references.test.ts` | covered |
| R4 | `styles.items[k].x[].resourceId` | file resource named by a style entry carrier | `styles.items` | `x.resourceId` | `resources` | `validateCarriers` at `styles.<key>` | collected | `tests/r1-reference-coverage.test.ts` | covered |
| R5 | `numbering.items[k].x[].resourceId` | file resource named by a numbering definition carrier | `numbering` | `x.resourceId` | `resources` | `validateCarriers` at `numbering.<key>` | **added** | `tests/r1-reference-coverage.test.ts` (negative: pinned order refuses it) | added / unreachable |
| R6 | `numbering.items[k].levels[].marks[].styleId` | character style applied to a numbering level | `numbering.levels[]` | `levels[N].marks.styleId` | `styles` | `validateMarkSet` at `numbering.<key> level[N]` | **added** | `tests/r1-reference-coverage.test.ts` (negative: pinned order refuses it) | added / unreachable |
| R7 | `numbering.items[k].levels[].marks[].x[].resourceId` | file resource named by a level mark carrier | `numbering.levels[].marks[]` | `levels[N].marks.x.resourceId` | `resources` | `validateCarriers` at a level mark | **added** | `tests/r1-reference-coverage.test.ts` (negative) | added / unreachable |
| R8 | `numbering.items[k].levels[].x[].resourceId` | file resource named by a level carrier | `numbering.levels[]` | `levels.x.resourceId` | `resources` | `validateCarriers` at `numbering.<key> level[N]` | **added** | `tests/r1-reference-coverage.test.ts` (negative) | added / unreachable |
| R9 | `numberingInstances.items[k].numberingId` | the definition an instance resolves to | `numberingInstances` | `numberingId` | `numbering` | `validateNumberingInstances` (`numberingIds`, `numberingInstanceMismatch`) | collected | `tests/registry-references.test.ts` | covered |
| R10 | `numberingInstances.items[k].x[].resourceId` | file resource named by an instance carrier | `numberingInstances` | `x.resourceId` | `resources` | `validateCarriers` at an instance | collected | `tests/registry-references.test.ts` | covered |
| R11 | `resources.items[k].x[].resourceId` | file resource named by a resource descriptor carrier | `resources` | `x.resourceId` | `resources` | `validateCarriers` at a resource | collected | `tests/registry-references.test.ts` | covered |
| R12 | `resources.items[k].font.substitute` | the font a font descriptor substitutes | `resources` (font) | `font.substitute` | `resources` | `validateFont` (`fontResourceIds`) | collected, `expectKind: font` | `tests/registry-references.test.ts` | covered |
| R13 | `styles.defaults.marks[].styleId` | character style applied by the catalog defaults | `styles.defaults.marks` | `marks.styleId` | `styles` | `validateMarkSet` at `styles defaults` | **added** | `tests/r1-reference-coverage.test.ts` (negative: pinned order refuses it) | added / unreachable |
| R14 | `styles.defaults.marks[].x[].resourceId` | file resource named by a defaults mark carrier | `styles.defaults.marks` | `marks.x.resourceId` | `resources` | `validateCarriers` at a defaults mark | **added** | `tests/r1-reference-coverage.test.ts` (positive at `styles[defaults].marks[1]`) | added |
| R15 | `styles.items[k].marks[].styleId` | character style applied by a style entry mark | `styles.items[].marks` | `marks.styleId` | `styles` | `validateMarkSet` at `styles.<key>` | **added** | `tests/r1-reference-coverage.test.ts` (positive at `styles[Heading1].marks[2]`) | added |
| R16 | `styles.items[k].marks[].x[].resourceId` | file resource named by a style entry mark carrier | `styles.items[].marks` | `marks.x.resourceId` | `resources` | `validateCarriers` at a style entry mark | **added** | `tests/r1-reference-coverage.test.ts` (positive) | added |
| R17 | `styles.items[k].conditions.<name>.marks[].styleId` | character style applied by a table-style condition | `styles.items[].conditions` | `conditions.<name>.marks.styleId` | `styles` | `validateMarkSet` at a condition holder | **added** | `tests/r1-reference-coverage.test.ts` (positive at `styles[Grid].conditions.firstRow.marks[0]`) | added |
| R18 | `styles.items[k].conditions.<name>.marks[].x[].resourceId` | file resource named by a condition mark carrier | `styles.items[].conditions.*.marks` | `conditions.<name>.marks.x.resourceId` | `resources` | `validateCarriers` at a condition mark | **added** | `tests/r1-reference-coverage.test.ts` (positive) | added |
| R19 | `styles.items[k].format.numbering.numberingId` | numbering a style's format applies | `styles.items[].format` | `format.numbering.numberingId` | `numbering` | `resolveStyleNumbering` (`numberingIds`, `numberingLevels`) | **added** | `tests/r1-reference-coverage.test.ts` (positive and dangling negative) | added |
| R20 | `settings.x[].resourceId` | file resource named by a settings carrier | `settings` | `settings.x.resourceId` | `resources` | `validateCarriers` at `settings` | **added** | `tests/r1-reference-coverage.test.ts` (negative: pinned order refuses it) | added / unreachable |

## 3. The twelve confirmed omissions

R5, R6, R7, R8, R13, R14, R15, R16, R17, R18, R19, R20. WE-M1.2 stopped at the registry entry: it collected an
entry's own references and its own carriers, but never a holder **inside** an entry (a style's marks, a style's
conditions, a numbering definition's levels) and never the settings node, which sits outside structural traversal.

The correction records each reference against the **holder that carries it**, not the entry alone: a style entry
mark is a `RegistryAddress` (`registry styles[Heading1]`) only for the entry's own carriers, and a
`RegistryLocation` (`registry-location styles[Heading1].marks[2]`) for a mark inside the entry. That is what keeps
two marks in one entry from collapsing onto one another and keeps a condition mark distinguishable from an entry
mark.

## 4. Reachability under the pinned validator

The pinned validator evaluates, in order: `settings` (including its carriers), then `numbering`, then
`numberingInstances`, then `resources`, then `styles`, then content. A payload that names a resource is therefore
checked against a registry that has not been populated yet at `settings` and at `numbering`, and a style mark is
checked against a style set that has not been populated yet inside `styles defaults`. The observable consequence is
`validation.dangling-reference` at those positions, which the R1 suite pins as a refusal.

Consequently R5, R6, R7, R8, R13 and R20 cannot appear in an accepted document today. They are still collected,
because the collector's job is the contract's positions, not the validator's evaluation order, and because a
collector that skipped them would silently under-report if the upstream order ever changed. **No ordering change was
introduced**; recording the ordering as a refusal is the corrective action available without an upstream proposal.

## 5. What the audit did not change

- No upstream specification change, no new diagnostic code, no new classification.
- No reference semantics inferred for arbitrary extension payloads, unknown property bags, or opaque numeric lexemes.
- Namespace resolution stays deterministic: every edge carries its namespace and expected kind, and resolution
  answers `resolved`, `unresolved` or `kind-mismatch` without fetching anything.
- The 53 pinned fixtures keep their expected outcomes (19 accept / 34 refuse), unchanged by the added collection.
