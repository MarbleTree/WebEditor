# WE-M0 directive — Discovery and baseline

Revision: 1.0 | Date: 2026-11-28 | Status: proposed for owner approval

Authorization: proposed immediate assignment, discovery only.

## Scope
- WE-M0.1: Repository inventory
- WE-M0.2: Contract and dependency reconciliation
- WE-M0.3: Baseline build and tests
- WE-M0.4: v1 fixtures and capability inventory
- WE-M0.5: ADR review and M1 directive

## Dependencies and acceptance
Dependency: DP-M0. Deliverables: Inventory, fixtures, baseline tests, ADR reconciliation. Gate: Owner approves M1 directive. Apply TEST_STRATEGY.md and project governance. Record actual approved DJSON revision, commit, tests, deviations and deferred work. No silent contract changes.

## Execution instructions for implementation agent
- Inspect repository tree, solution/project files, JS modules, models, renderer, component API, services, docs, tests and CI. Record paths and commit SHA; inspect DP approved contract, ADRs and milestone evidence if accessible. Report missing access rather than guessing.
- Run existing build/test commands (discover actual solution and tooling); record environment, commands, exit codes and counts. Do not fix unrelated failures. Capture representative v1 fixtures with synthetic/non-sensitive data and expected behavior, including malformed and unknown content if applicable.
- Trace load/edit/save, selection, undo, clipboard, resource upload/proxy, authorization, HTML safety and host coupling. Record security risks (including previously reported proxy authorization and orphan-resource concerns) as verified or unverified.
- Compare actual v1 shape with approved DJSON; identify mismatches, migration owner, unsupported capabilities and shared fixture needs. Verify whether r0.4 is approved and which DP capabilities exist. Reconcile ADRs, TypeScript build integration, test tooling, browser support, package boundaries and incremental rollout.
- Produce `WE-M0-Discovery.md`, updated `CAPABILITY_MATRIX.md`, proposed ADR updates, baseline evidence and a concrete `WE-M1-Directive.md` revision with file-level scope, dependencies, tests and acceptance criteria. Append migration log. Keep existing documentation/history intact.

## Out of scope
No production feature implementation, dependency installation into repository, broad refactor, wire contract change, migration of stored documents or release. Documentation and non-invasive baseline fixture capture only; ask before any test harness or production code changes. Stop after report and request review.

## Acceptance checklist
- [ ] Source inventory and baseline commit recorded.
- [ ] Build/test results and failures recorded, or explicit access blocker.
- [ ] v1 corpus and capability evidence recorded.
- [ ] Shared contract revision and DP dependency status verified or blockers listed.
- [ ] ADR alternatives and migration/security risks documented.
- [ ] M1 directive ready for architecture review and owner approval.
