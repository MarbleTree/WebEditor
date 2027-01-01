# WE-M1.6-CP0 — Production Editor Architecture and Integration Planning

**Status:** **received and executed.** This is the record of the directive as it was received, together with the
clarification that accompanied it. It authorizes **documentation-only planning** for WE-M1.6 — Basic Renderer and
Blazor Integration, hereafter described as **Production Editor and Blazor Integration**. It authorizes **no
implementation checkpoint**, and it does not itself accept the architecture it asks for.
**Date:** 2026-12-31
**Revision:** 1.0
**Directive revision:** 1.0
**Checkpoint:** WE-M1.6-CP0 — planning only.

---

## 1. Entry authorization

**WE-M1.5, including its corrective deliveries, is formally accepted and closed.** WE-M1.6-CP0 begins here.

Accepted baseline, as supplied by the directive and re-verified against this repository before any file was written
(**PF-1** — figures are re-read, not copied):

| Item | Recorded | Verified at entry |
|---|---|---|
| Repository HEAD | `8353044338343894b96da670485291078444d636` | **matches**; `git status --porcelain` empty; branch `master` |
| Accepted WE-M1.5 implementation revision | `4d82f4718b8cec078c6d3b6d64de838c277b9cde` | **present in history** |
| Linux CI run 208 | `53093019325`, successful | recorded; not re-run at CP0 |
| TypeScript unit tests | **3 207** across **131** files | recorded baseline; re-run as a gate (§15) |
| Chromium Playground tests | **254** | recorded baseline; re-run as a gate (§15) |
| .NET tests | **130** | recorded baseline; re-run as a gate (§15) |
| Canonical engine artifact | **424 678 bytes** | re-hashed: **424 678 B** `fcf8b97ce9aa9e2cdb6dd65a81d8e613d1780fd6cfb42ce4870f4e15a685656e` |
| Canonical engine SHA-256 | `fcf8b97c…` | **matches** |

**No unexpected baseline change was found.** The shared browser artifact re-hashes to **260 723 B**
`3b32993357a309f8e441d34f8d2465e50f5dc230ab0a3b0c8c90a29a9e780ce1`, the Playground artifact to **58 921 B**
`1b85c096d860bfd97a55e4a6e48b47d4758cbb42bdd7cffa819c276320cbac60`, and the Blazor interop verification harness to
**14 568 B** `d96ca5ed3b1f3d4f97fa26f5f2096cac396586041e2a7edcf9ab843024a4d153`. These are the identities the WE-M1.5
closure record carries, and they are unchanged.

---

## 2. Objective

Design the transition from the accepted Developer Playground editing foundation (the WE-M1.4-P series and WE-M1.5)
to a **reusable, production-oriented WebEditor v2 Blazor component**.

The production editor must consume the existing canonical engine and the accepted shared browser editor session.
**It must not become a second editor implementation, and it must not be a production wrapper around the Developer
Playground.**

The component must be suitable for future integration into RiverAtrium and other independent host applications.

---

## 3. Mandatory architectural principles

All accepted architectural decisions and implementation contracts from WE-M1.0 through WE-M1.5 are preserved. The
following are mandatory and are binding on every proposal in this checkpoint:

1. The canonical DJSON model is the sole authoritative document state.
2. The DOM remains a disposable presentation projection.
3. Editing operations execute through the accepted canonical transaction engine.
4. The browser-local editor session owns interaction, selection, navigation and history.
5. Blazor must not become a second authoritative document model.
6. No per-keystroke .NET or SignalR round trip.
7. No DOM or HTML reconstruction of canonical document state.
8. No duplicate transaction dispatcher, renderer, navigation engine or history implementation.
9. No modification of DJSON v2 wire semantics.
10. No runtime dependency on DocumentPlatform, ArticleService or StorageService.
11. No DJSON v1 compatibility or migration requirement.
12. No weakening of accepted resource limits, protection predicates or refusal behavior.

The proposed architecture is reconciled with **ADR-005**, **ADR-012**, the accepted engine API (`ENGINE_API.md`),
the browser interaction contract and the WE-M1.5 history contracts (**ADR-013**). Required ADR amendments are
identified individually and left **pending architectural approval**.

---

## 4. Work packages

| WP | Package | Authoritative document |
|---|---|---|
| **WP1** | Repository and component inventory, with classification and concrete evidence | `WE-M1.6-ArchitecturePlan.md` §1 |
| **WP2** | Production component architecture, boundaries, packaging comparison, dependency direction | `WE-M1.6-ArchitecturePlan.md` §2–§5 |
| **WP3** | Proposed typed host-facing API contract, document ownership, notification and transport semantics | `WE-M1.6-HostIntegrationContract.md` §1–§8 |
| **WP4** | Browser ownership and component lifecycle contract | `WE-M1.6-HostIntegrationContract.md` §9 |
| **WP5** | Production assets and development isolation; revised isolation gate | `WE-M1.6-ArchitecturePlan.md` §6 + `WE-M1.6-VerificationPlan.md` §7 |
| **WP6** | Production editor UI and article-page reference integration | `WE-M1.6-ArchitecturePlan.md` §7–§8 |
| **WP7** | Capability boundaries, parity reconciliation and technical debt | `WE-M1.6-ImplementationPlan.md` §6 + `WE-TECHNICAL-DEBT.md` §50 |
| **WP8** | Proposed implementation sequence WE-M1.6-A … WE-M1.6-D | `WE-M1.6-ImplementationPlan.md` §1–§5 |
| — | Verification matrix | `WE-M1.6-VerificationPlan.md` |

---

## 5. Prohibited changes

CP0 is a documentation-only checkpoint. The following may not be modified:

C# or TypeScript source · Razor components · JavaScript modules · test source · generated artifacts · canonical
DJSON specifications · project configuration · build or publication configuration · CI workflows · resource
allowances · existing history algorithms · existing normative editing semantics.

Where a design prerequisite requires an implementation change, it is **documented and assigned to a proposed future
checkpoint** rather than made here.

---

## 6. Clarification to the directive, as received

> CP0 is a documentation-only architectural planning checkpoint. The expected deliverables are six distinct milestone
> documents, together with narrowly scoped reconciliation of existing governance documentation.
>
> The **ArchitecturePlan** owns the system architecture, component boundaries, repository inventory and proposed
> architectural decisions. The **HostIntegrationContract** owns the proposed typed Blazor API, browser interop,
> document ownership, notification semantics and lifecycle contracts. The **ImplementationPlan** owns the checkpoint
> A–D breakdown, implementation scope, dependencies, sequencing and exit criteria. The **VerificationPlan** owns
> automated verification requirements, manual acceptance scenarios, production isolation requirements and regression
> gates. The **Directive** preserves the authorization received. The **Completion** record summarizes the delivery,
> proposed decisions, unresolved questions and verification evidence.
>
> Avoid duplicating normative contracts across documents. Establish one authoritative location for each proposed
> contract and reference it from other documents.
>
> For each material architectural decision, provide: actual repository evidence; available alternatives; recommended
> approach; benefits, risks and trade-offs; affected components and contracts; required verification; and
> **Status: Proposed — awaiting Project Lead approval.**
>
> Explicitly address component packaging, production asset inclusion, host API, document ownership, interop transport,
> lifecycle management, production UI and article-page integration.
>
> The proposed C# interfaces and component parameters may appear as illustrative code in Markdown documentation.
> **Do not add them to production source files.**
>
> Preserve the accepted WE-M1.5 baseline and all existing implementation behavior. Do not initiate additional
> benchmarking, native IME investigation or implementation work.
>
> Execute the existing applicable verification gates and confirm CI at the delivered HEAD.
>
> Completion of CP0 means that the architecture is sufficiently specified for architectural review. It does **not**
> mean that the proposed architecture is accepted or that WE-M1.6-A is authorized.
>
> Commit, push and submit the CP0 planning delivery for Project Lead review.

---

## 7. Completion gate, as received

Before submitting: confirm the accepted WE-M1.5 entry baseline; ensure all proposed work packages are documented;
reconcile architectural and roadmap status; confirm no implementation changes are included; confirm existing generated
artifacts remain unchanged; run the existing applicable verification gates; commit and push the planning delivery;
confirm Linux CI at the delivered HEAD; report commit identity, CI run identity, changed files, proposed architectural
decisions, unresolved questions and any verification limitations.

Record WE-M1.6-CP0 as **delivered and awaiting Project Lead architectural review**. **Do not record architectural
acceptance on behalf of the Project Lead. Do not begin WE-M1.6-A or any other implementation checkpoint until
separately authorized.**

---

## 8. Directive text preserved

The full directive body (§1–§15 above in the received instruction) is preserved by this record's structure: the
objective, the twelve mandatory principles, the eight work packages, the prohibited-change list and the completion
gate are reproduced in the sections above. The documents listed in §4 are the delivery. Nothing in this checkpoint
changes the meaning of any accepted WE-M1.0 … WE-M1.5 contract.
