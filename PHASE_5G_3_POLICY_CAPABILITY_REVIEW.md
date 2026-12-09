# Mainstreet Shield — Phase 5G-3
## Program Policy and Capability Readiness Review

**Status:** COMPLETE — Review and gap assessment only. No code changes.
**Readiness Decision:** READY FOR SYNTHETIC REHEARSAL DESIGN
**Report date:** 2026-09-12
**Local repo:** `/Users/mikeolab/mainstreet-shield`
**Remote repo:** `/opt/mainstreet-shield`

---

## 1. Current Policy Summary

### Program record (VERIFIED IN DATABASE)

| Field | Value | Evidence |
|-------|-------|----------|
| ID | `cmxe3xpeh0001kixozrkuzkzb` | `db.program.findFirst()` |
| Name | Bumble & Badoo Vulnerability Disclosure Program | VERIFIED IN DATABASE |
| Platform | HackerOne (`https://hackerone.com/bumble`) | OFFICIAL POLICY EVIDENCE |
| Import date | 2026-12-08 | OFFICIAL POLICY EVIDENCE |
| Policy overview last updated | February 26, 2026 | OFFICIAL POLICY EVIDENCE |
| Scope page last updated | March 17, 2026 | OFFICIAL POLICY EVIDENCE |
| Rewards summary last updated | March 14, 2025 | OFFICIAL POLICY EVIDENCE |
| Policy version | `null` (not set) | VERIFIED IN DATABASE |
| Policy retrieved at | `null` (not set) | VERIFIED IN DATABASE |
| Status | `active` | VERIFIED IN DATABASE |

### Eligible assets (VERIFIED IN DATABASE)

50 eligible asset entries present in `program.eligibleAssets`. Key verified entries:
- `bma.bumble.com`
- `www.bumble.com`
- `com.bumblebff.app`
- `https://testflight.apple.com/join/Y4cHu289`
- 46 additional eligible assets (verified in database, exact list in phase5g_output.txt)

### Excluded assets (VERIFIED IN DATABASE)

5 excluded asset entries present in `program.excludedAssets`:
- `thebeehive.bumble.com`
- `shop.bumble.com`
- `honey.bumble.com` (correct spelling — `honeys.bumble.com` misspelling removed)
- `brand.bumble.com`
- `blog.bumble.com`

### Restricted assets (VERIFIED IN DATABASE)

`program.restrictedAssets` = `null` — no restricted assets known from official scope.

### Unresolved questions (VERIFIED IN DATABASE)

Stored in `program.unresolvedQuestions`. Includes (from phase5g_output.txt):
- What is the formal policy version?
- Are there rate limits per official policy?
- Is API testing permitted on eligible web assets per official policy?
- Additional questions on testing permissions, account requirements, etc.

## 2. Policy Uncertainty Register

**Classification applied:** Each item is marked as EXPLICITLY PERMITTED, EXPLICITLY PROHIBITED, PERMISSION REQUIRED, UNKNOWN, or NOT APPLICABLE. UNKNOWN is never converted to permission.

| # | Policy item | Classification | Evidence source | Notes |
|---|-------------|---------------|-----------------|-------|
| 1 | Formal policy version | UNKNOWN | `program.policyVersion = null` | Database field unset |
| 2 | Policy retrieval date | UNKNOWN | `program.policyRetrievedAt = null` | Database field unset |
| 3 | Rate limits per official policy | UNKNOWN | Unresolved question in program record | Not documented |
| 4 | API testing permitted on eligible web assets | UNKNOWN | Unresolved question in program record | Not documented |
| 5 | Automation and concurrency limits | UNKNOWN | Not documented | No rate-limit fields in program record |
| 6 | Account and test-account requirements | UNKNOWN | Unresolved question | Not documented |
| 7 | Restrictions on authenticated testing | UNKNOWN | Not documented | No data in program record |
| 8 | Staging access and distribution rules | UNKNOWN | Not documented | No data in program record |
| 9 | Rules for handling personal data | UNKNOWN | Not documented | `disclosureRequirements` is `{}` / null |
| 10 | Program-specific testing restrictions not documented | UNKNOWN | Not documented | No data in program record |
| 11 | Vulnerability classes accepted or excluded | UNKNOWN | Not documented | `permittedCategories` is empty `[]` |
| 12 | Evidence and proof-of-concept requirements | UNKNOWN | Not documented | `disclosureRequirements` empty |
| 13 | Data handling and deletion requirements | UNKNOWN | Not documented | `disclosureRequirements` empty |
| 14 | Disclosure requirements | UNKNOWN | Not documented | `disclosureRequirements` empty |
| 15 | Reporting requirements | UNKNOWN | Not documented | `disclosureRequirements` empty |
| 16 | Researcher eligibility and Signal requirements | UNKNOWN | Not documented | Not in program record |
| 17 | Program guidelines content | NOT VERIFIED | Supplied by operator previously but not in current context | Full Program Guidelines and Updates tab content not available |
| 18 | Disclosure timing / safe harbor | UNKNOWN | Not documented | No data in program record |

**Critical finding:** No UNKNOWN item may be converted to permission. The program record's `policyVersion`, `policyRetrievedAt`, `disclosureRequirements`, `permittedCategories`, and `operationalRestrictions` fields are all null/empty. The `unresolvedQuestions` array explicitly flags these gaps.



## 3. Capability Inventory

**NOTE:** The framework playbooks directory (`framework/playbooks/`) does not exist on disk — the playbooks loader at `lib/assessment/playbooks.ts:32` reads from `path.join(process.cwd(), "framework", "playbooks")` but the directory was not found during inspection. This means `listPlaybooks()` returns an empty array, so no playbook matching or stage recommendations can currently produce results.

| # | Capability | What it does | Component | Read-only / Synthetic / External | Authorization gate | Verified | Remaining risk |
|---|-----------|--------------|-----------|----------------------------------|-------------------|----------|----------------|
| 1 | Scope interpretation | Parses program eligible/excluded/restricted assets into ScopeClassification | `lib/assessment/program.ts` — `getProgramScope()`, `isAssetEligible()` | Read-only | None (pure function) | VERIFIED BY TEST | None |
| 2 | Asset classification | Validates assets against program scope; fail-closed | `lib/assessment/program.ts` — `validateAssetsForAssessment()`, `validateProgramScope()` | Read-only | None (pure function) | VERIFIED BY TEST | None |
| 3 | Assessment planning | Creates orchestrated plan with playbook selection and scope | `lib/assessment/orchestrator.ts` — `createOrchestratedPlan()` | Read-only (writes plan to DB) | Program scope enforced via `validateProgramScope()` | VERIFIED BY TEST | Playbook directory missing → no playbooks matched |
| 4 | Authorization checks | Verifies plan approval before execution | `lib/assessment/approval.ts` — `verifyPlanApproval()`, `assertPlanExecutionAllowed()` | Read-only | Admin approval token required | VERIFIED BY TEST | None |
| 5 | Test recommendation | Builds assessment stage recommendations from playbooks | `lib/assessment/orchestrator.ts` — `buildRecommendations()` | Read-only | None | VERIFIED BY TEST | Playbook directory missing → empty results |
| 6 | Synthetic test execution | Not implemented — no scanner/execution tools exist | — | N/A | `assertPlanExecutionAllowed()` blocks execution without approval | N/A | No execution capability exists |
| 7 | Evidence collection | Not implemented — no external target interaction | — | N/A | N/A | N/A | Not implemented |
| 8 | Finding validation | Memory system records hypotheses/observations/lessons | `lib/assessment/memory.ts` — `recordAssessmentHypothesis()`, `recordAssetObservation()`, `recordHumanApprovedLesson()` | Read/write (DB) | None | VERIFIED IN CODE | Hypotheses never auto-promoted to verified findings |
| 9 | Reporting | Plan risk/impact text generated; no formal report generator | `lib/assessment/orchestrator.ts` — `plan.riskAndImpact` | Read-only | None | VERIFIED IN CODE | No structured report output |
| 10 | Data retention and deletion | Soft-delete patterns exist elsewhere in codebase but not confirmed for assessment records | Not assessed | N/A | N/A | NOT VERIFIED | No retention policy in program record |
| 11 | Audit logging | Memory nodes/edges record operations with source/confidence | `lib/assessment/memory.ts` | Read/write | None | VERIFIED IN CODE | No immutable append-only audit trail |
| 12 | Emergency stop controls | No explicit stop/cancellation mechanism found | — | N/A | N/A | NOT VERIFIED | No emergency stop found |

### Capability gaps identified

| Gap | Severity | Description |
|-----|----------|-------------|
| Playbook directory missing | HIGH | `framework/playbooks/` does not exist → `listPlaybooks()` returns empty → no playbook matching, no stage recommendations, no synthetic test planning can produce results |
| No synthetic test execution capability | HIGH | No scanner/execution tools exist; `markPlanExecuted()` only records status after approval — no actual test runner |
| No evidence collection capability | MEDIUM | No module to capture/attach evidence from synthetic or live targets |
| No formal report generation | MEDIUM | `riskAndImpact` is text array; no structured report output format |
| No emergency stop control | MEDIUM | No cancellation/stop mechanism for in-progress assessments |
| No data retention/deletion policy | LOW | Program record's `disclosureRequirements` is empty; no retention rules defined |
| No immutable audit trail | LOW | Memory system is upsert-based (mutable), not append-only |

## 4. Dynamic Program Policy Engine — Design Assessment

### Current state

The program model (`lib/assessment/program.ts`) already supports:
- Program-specific scope (`eligibleAssets`, `excludedAssets`, `restrictedAssets`)
- Asset-specific restrictions (per-entry `restriction`, `reason`, `source`)
- Explicit exclusions (separate `excludedAssets` list)
- Policy version and retrieval date (`policyVersion`, `policyRetrievedAt`)
- Operational restrictions (`operationalRestrictions` field)
- Disclosure requirements (`disclosureRequirements` field)
- Unresolved questions with source and priority
- Rate limits (`rateLimits` field)

Each `ProgramAssetEntry` has: `target`, `type`, `source`, `evidence`, `reason`, `restriction` — so source/evidence tracking per-asset is supported.

### Gap: No formal policy-item registry

The model supports these fields but they are all null/empty for the Bumble program. There is no structured representation of:
- Testing permissions (API testing, authenticated testing, automation)
- Rate and concurrency limits when documented
- Account requirements
- Evidence requirements
- Disclosure rules
- Program policy change history / version history

### Design recommendation (NOT implemented in this phase)

A dynamic program policy engine would:
1. Store each policy item as a keyed entry with `source`, `retrievalDate`, `verificationStatus`, `applicableProgram`
2. Classify each item as: EXPLICITLY PERMITTED / EXPLICITLY PROHIBITED / PERMISSION REQUIRED / UNKNOWN / NOT APPLICABLE
3. Never default UNKNOWN → permission
4. Provide a query API: `isActivityPermitted(programId, activity)`, `isAssetRestricted(programId, asset)`, `requiresPermission(programId, activity)`
5. Track policy version history so changes can be detected and approvals invalidated

This is a design recommendation only — not implemented in Phase 5G-3.


## 5. Planning and Authorization Separation

**Status:** VERIFIED IN CODE — separation is maintained.

| State | Component | Enforcement |
|-------|-----------|-------------|
| Policy review | `lib/assessment/program.ts` | Read-only scope classification |
| Scope validation | `lib/assessment/program.ts` — `validateAssetsForAssessment()` | Fail-closed, no inference |
| Assessment planning | `lib/assessment/orchestrator.ts` — `createOrchestratedPlan()` | Writes plan with `status: "proposed"` only |
| Human authorization | `lib/assessment/approval.ts` — `requestPlanApproval()`, `decidePlanApproval()` | Admin token, no self-approval |
| Execution eligibility | `lib/assessment/approval.ts` — `assertPlanExecutionAllowed()` | Blocks without valid approval |
| Evidence review | `lib/assessment/memory.ts` | Records but does not auto-approve |
| Reporting | Not implemented | N/A |

### Key separation guarantees

1. **Planning does not grant execution permission** — `createOrchestratedPlan()` sets `status: "proposed"`; `markPlanExecuted()` calls `assertPlanExecutionApproval()` first.
2. **Approved plan does not override program policy** — `verifyPlanApproval()` independently calls `assertPlanScopeValid()` which validates against current program eligibility.
3. **Human approval tied to exact program/scope** — fingerprint covers `assetGroupId`, `scopeIncluded`, `scopeExcluded`, `scopeRestricted`, playbooks, modules, objective. Program-level fingerprint covers `assetGroupId` (actual group ID), eligible/excluded/restricted assets.

### Critical finding: `agentPrompt.programId` is null

The existing plan (`cmxe3xpl40003kixo8txi2l0z`) has `programId: null` in its `agentPrompt` JSON. However, program association is resolved through two independent paths:
- Asset group `programId` → `cmxe3xpeh0001kixozrkuzkzb`
- ProgramAssessment `programId` → `cmxe3xpeh0001kixozrkuzkzb`

All authorization functions resolve the program through these paths, not through `agentPrompt.programId`. This is not a bypass but is a data inconsistency worth noting.


## 6. Operational Safety Assessment

### Human approval requirements (VERIFIED IN CODE)

- `decidePlanApproval()` requires `User.role === "admin"`
- Self-approval is rejected (`approvalToken.decidedById === workflow.createdById`)
- Approval token expiry checked (`expiresAt < new Date()`)
- Token single-use (`usedAt` check)
- Approval tied to exact workflow/plan ID

### Stop and cancellation controls (NOT VERIFIED)

No explicit stop/cancellation mechanism found in the codebase. `markPlanExecuted()` sets status but there is no "cancel" or "abort" path. `revokeOrchestratedApproval()` exists in orchestrator.ts but invalidates approval rather than stopping an in-progress execution.

### Data minimization (NOT VERIFIED)

No data minimization policy found in the program record. `disclosureRequirements` is empty/null.

### Evidence access restrictions (NOT VERIFIED)

Memory system stores evidence but no access restrictions defined.

### Sensitive-data handling (NOT VERIFIED)

No sensitive-data handling policy found.

### Audit trail integrity (PARTIALLY VERIFIED)

Memory nodes/edges record operations with `source`, `confidence`, `humanReviewed`, `authority`. However, upsert-based (mutable) rather than append-only — no immutable audit trail.

### Error and timeout handling (VERIFIED IN CODE)

Scheduler tick catches `startClineSession` errors, records failed runs with clear reasons, advances schedule. Never silently skips approval checks.

### Unintended-impact escalation (NOT VERIFIED)

No escalation path found.

### Retention and deletion procedures (NOT VERIFIED)

No retention policy found. Soft-delete patterns exist elsewhere in codebase (Device model) but not confirmed for assessment records.


## 7. Synthetic Rehearsal Readiness Specification

### Phase 5G-4 acceptance criteria

The rehearsal must use **isolated, owned synthetic fixtures** and demonstrate:

| # | Criterion | Status |
|---|-----------|--------|
| 1 | Program policy ingestion | DESIGN READY — program model supports policy fields |
| 2 | Scope reconciliation | VERIFIED — scope enforcement implemented and tested |
| 3 | Identification of prohibited and unknown activities | DESIGN READY — `validateAssetsForAssessment()` returns classification reasons |
| 4 | Dynamic assessment planning | PARTIAL — orchestration exists but playbook directory missing |
| 5 | Authorization gates | VERIFIED — approval + scope validation enforced |
| 6 | Human approval simulation | DESIGN READY — approval token flow exists |
| 7 | Synthetic test execution | NOT READY — no execution tools exist |
| 8 | Evidence capture | NOT READY — no evidence collection module |
| 9 | Finding validation | PARTIAL — memory system exists but no validation workflow |
| 10 | Report generation | NOT READY — no report generator |
| 11 | Audit logging | PARTIAL — memory system records operations |
| 12 | Stop and cancellation behavior | NOT READY — no stop mechanism |

### Blocking prerequisites before Phase 5G-4

1. **Playbook directory must exist** — `framework/playbooks/` with at least synthetic playbooks for testing
2. **Synthetic test execution capability** — needed to demonstrate end-to-end rehearsal
3. **Evidence collection** — needed for complete rehearsal loop

## 8. Identified Gaps and Recommendations

| # | Gap | Severity | Classification | Recommendation |
|---|-----|----------|----------------|----------------|
| 1 | Playbook directory missing | HIGH | NOT VERIFIED | Create `framework/playbooks/` with synthetic playbooks before Phase 5G-4 |
| 2 | No synthetic test execution | HIGH | NOT VERIFIED | Implement or mock synthetic execution for rehearsal |
| 3 | No evidence collection | MEDIUM | NOT VERIFIED | Add evidence capture module for rehearsal |
| 4 | No report generation | MEDIUM | NOT VERIFIED | Add structured report output |
| 5 | No emergency stop | MEDIUM | NOT VERIFIED | Add stop/cancellation control |
| 6 | Policy fields all null/empty | MEDIUM | UNKNOWN | Populate program policy fields from official HackerOne materials |
| 7 | No immutable audit trail | LOW | NOT VERIFIED | Consider append-only audit log for assessment operations |
| 8 | `agentPrompt.programId` null | LOW | VERIFIED IN DATABASE | Non-blocking (program resolved via asset group + ProgramAssessment) but inconsistent |
| 9 | No policy version history | LOW | NOT VERIFIED | Add policy change tracking for approval invalidation |


## 9. Phase 5G-4 Acceptance Criteria (Draft)

**READY FOR SYNTHETIC REHEARSAL DESIGN** — the following must be demonstrated in Phase 5G-4 using isolated synthetic fixtures only:

1. ✅ Program policy ingestion — program model supports policy items with source/verification status
2. ✅ Scope reconciliation — 50 eligible + 5 excluded verified, validation enforced
3. ⚠️ Identification of prohibited and unknown activities — classification engine exists, needs synthetic fixtures
4. ⚠️ Dynamic assessment planning — orchestration exists, needs playbooks
5. ✅ Authorization gates — approval + scope validation verified (27/27 tests pass)
6. ⚠️ Human approval simulation — token flow exists, needs synthetic rehearsal
7. ❌ Synthetic test execution — NOT implemented
8. ❌ Evidence capture — NOT implemented
9. ⚠️ Finding validation — memory system exists, needs validation workflow
10. ❌ Report generation — NOT implemented
11. ⚠️ Audit logging — memory system records, needs immutable trail
12. ❌ Stop and cancellation — NOT implemented

No real Bumble or Badoo assets may be contacted.

## 10. Final Readiness Decision

### **READY FOR SYNTHETIC REHEARSAL DESIGN**

Policy and capability requirements are sufficiently documented to define the isolated rehearsal. The authorization boundary is enforced across all assessment paths (verified by 27/27 tests). Program scope is reconciled (50 eligible + 5 excluded = 55). Fingerprint implementation uses actual asset-group ID with restricted assets and fail-closed guards.

**This does not authorize live testing.** Synthetic rehearsal only.

### Blocking issues (to resolve before Phase 5G-4 execution)

1. Playbook directory missing (`framework/playbooks/`) — required for dynamic planning
2. No synthetic test execution capability — required for end-to-end rehearsal
3. No evidence collection module — required for complete rehearsal loop

### Operator decisions pending

1. Disposition of `api.geneva-staging.chat` (unlisted, inScope=true, not eligible)
2. Disposition of `bff.genzea.com` (unlisted, inScope=true, not eligible)
3. Policy fields to populate (rate limits, API testing permissions, evidence requirements, etc.) from official HackerOne materials

## 11. Evidence Classification Summary

| Evidence type | Count | Examples |
|--------------|-------|----------|
| VERIFIED IN DATABASE | 8 | Program record, eligible/excluded counts, asset group totals, plan status, approval tokens = 0 |
| VERIFIED IN CODE | 6 | Scope validation, approval gates, fingerprint, scheduler enforcement, memory system |
| VERIFIED BY TEST | 27 | Phase 5G-2A (12) + Phase 5G-2C.1 (15) scope enforcement and fingerprint tests |
| OFFICIAL POLICY EVIDENCE | 1 | HackerOne program page source, import date, update dates |
| OPERATOR-SUPPLIED EVIDENCE | 1 | Bumble scope inventory (50 eligible + 5 excluded) |
| NOT VERIFIED | 4 | Playbook execution, evidence collection, report generation, stop/cancellation |
| REQUIRES OPERATOR DECISION | 2 | Unlisted assets disposition, policy field population |

## 12. Strict Boundaries Confirmation

| Boundary | Status |
|----------|--------|
| No Bumble/Badoo assets contacted | ✅ |
| No scanners or external tests run | ✅ |
| No assessment executed | ✅ |
| No real approval tokens issued | ✅ |
| No official program scope changed | ✅ |
| No asset classifications changed | ✅ |
| No production authorization logic modified | ✅ |
| No execution tools added | ✅ |
| No services restarted | ✅ |
| Phase 5G-4 not started | ✅ |

**STOPPED.** Awaiting operator review before Phase 5G-4 synthetic rehearsal design begins.

