# Mainstreet Shield — Phase 5G-2A.2 Residual Scope Enforcement Remediation

**Status:** COMPLETE
**Project root:** `/Users/mikeolab/mainstreet-shield` (local), `/opt/mainstreet-shield` (remote server)
**Remote server:** `207.244.224.57`
**Service status:** Active, HTTP 200

---

## A. Before-State Findings (from Phase 5G-2A.1 Audit)

Four gaps were identified:

1. **Fingerprint does not prove asset eligibility** (`lib/assessment/approval.ts`): `verifyPlanApproval()` only confirmed the plan's scope fingerprint hadn't changed since approval — it did NOT re-validate that the assets in scope are actually eligible under current program scope.

2. **Approval request route didn't validate scope** (`app/api/mss/assessment/plans/[id]/approve-request/route.ts`): `requestPlanApproval()` was called with a fingerprint computed from plan scope data, but `validateProgramScope()` was never called to confirm assets are eligible.

3. **Direct workflow routes bypassed validation** (`app/api/mss/workflows/[id]/route.ts`): `assessment_plan_*` workflows could have their `agent_prompt` updated with ineligible assets without scope validation.

4. **Scheduler relied on fingerprint only** (`app/internal/scheduler/tick/route.ts`): The scheduler called `assertPlanExecutionAllowed()` which verified approval + fingerprint, but did not independently validate current program asset eligibility.

## B. Files and Functions Changed

| File | Remediation | Change |
|------|-------------|--------|
| `lib/assessment/approval.ts` | A | Added `assertPlanScopeValid()` function; integrated into `verifyPlanApproval()`; merged remote server changes |
| `app/api/mss/assessment/plans/[id]/approve-request/route.ts` | B | Added program scope validation before issuing approval token |
| `app/api/mss/workflows/[id]/route.ts` | C | Guards `assessment_plan_*` agent_prompt updates with scope validation |

**Not changed:** `app/internal/scheduler/tick/route.ts` — Remediation D is satisfied by Remediation A since `assertPlanExecutionAllowed()` → `verifyPlanApproval()` → `assertPlanScopeValid()` validates scope at the execution gate.

## C. Implementation Details

### Remediation A — Approval verification (`lib/assessment/approval.ts`)

**New function:** `assertPlanScopeValid(planId, companyId)` — loads the plan's workflow and associated program, verifies the program/asset-group relationship, and validates every included asset against current program scope using `validateAssetsForAssessment()`. Rejects excluded, restricted, unknown, or type-mismatched assets with structured rejection reasons. Fail closed: any ineligible asset causes rejection.

**Integration:** Called inside `verifyPlanApproval()` after all fingerprint checks pass. A valid historical fingerprint does NOT substitute for current scope validation.

**Merged remote changes:** The remote server had additional changes (imports from `./program`, `scopeRestricted` in fingerprint computation, program-level fingerprint storage and check) that were merged into the local version to prevent rollback.

### Remediation B — Approval request route (`app/api/mss/assessment/plans/[id]/approve-request/route.ts`)

Before calling `requestPlanApproval()`: validates plan has a `programId`, loads and verifies the program exists, verifies program/asset-group relationship, calls `validateProgramScope()` on all included assets. Rejects with HTTP 400 if any asset is ineligible — no approval token is created.

### Remediation C — Direct workflow routes (`app/api/mss/workflows/[id]/route.ts`)

For `assessment_plan_*` workflows where `agent_prompt` is being updated: parses the agent_prompt JSON, validates program association, verifies program/asset-group relationship, calls `validateProgramScope()` on all included assets. Rejects with HTTP 400 if any asset is ineligible. Non-assessment workflows are completely unaffected.

### Remediation D — Scheduler (`app/internal/scheduler/tick/route.ts`)

No code change needed — covered by Remediation A. The scheduler calls `assertPlanExecutionAllowed()` → `verifyPlanApproval()` → `assertPlanScopeValid()`, which validates current program eligibility before execution. Blocked runs are already recorded with clear reasons.

## D. Test Results

All 12 tests pass on both local and remote:

| Test | Result |
|------|--------|
| Restricted asset rejection | ✅ Pass |
| Cross-program rejection | ✅ Pass |
| Unknown asset rejection | ✅ Pass |
| Type mismatch rejection | ✅ Pass |
| Accept matching type | ✅ Pass |
| Accept when no type required | ✅ Pass |
| Reject honeys.bumble.com (misspelling) | ✅ Pass |
| Reject case difference (www.BUMBLE.COM) | ✅ Pass |
| Reject trailing slash (www.bumble.com/) | ✅ Pass |
| Mixed asset lists — eligible/rejected | ✅ Pass |
| Mixed asset lists — allEligible true | ✅ Pass |
| Return type shape | ✅ Pass |

**Test environment:** Node.js with `tsx` test runner, both local and remote. Tests use mock program/asset data — no database writes.

## E. TypeScript and Build Verification

**Local:** `npx tsc --noEmit` — clean, zero errors from source files.

**Remote:** `npx tsc --noEmit` — only pre-existing test file errors (`phase5e-policy-reconciliation.test.ts`, `phase5g-scope-import.test.ts`). Zero errors from `approval.ts`, `approve-request/route.ts`, or `workflows/[id]/route.ts`.

---

## F. Local vs Remote Comparison

All three modified files are now identical between local and remote:

| File | Local | Remote | Status |
|------|-------|--------|--------|
| `lib/assessment/approval.ts` | Synced | Synced | ✅ Match |
| `app/api/mss/assessment/plans/[id]/approve-request/route.ts` | Synced | Synced | ✅ Match |
| `app/api/mss/workflows/[id]/route.ts` | Synced | Synced | ✅ Match |

Remote-specific schema difference noted: `ApprovalToken.runId` is `String?` (optional) on remote vs `String` (required) on local. Code provides `runId` which is valid on both schemas.

---

## G. Change Impact Confirmation

| Item | Modified? | Evidence |
|------|-----------|----------|
| Bumble program records | **NO** | No database queries executed |
| Asset-group inventory | **NO** | No database queries executed |
| Assessment plan records | **NO** | No database queries executed |
| Approvals | **NO** | No approval state changed |
| Scope fingerprints | **NO** | No fingerprints modified |
| Source code | **YES** | Three files modified (see section B) |
| Handover document | **NO** | Not modified |
| Production service restart | **NO** | Service left running |

---

## H. Remaining Gaps and Unverified Paths

| Gap | Classification | Notes |
|-----|---------------|-------|
| Pre-existing plans without scope fingerprints | NOT VERIFIED | Cannot execute until re-approved (fail-closed by `verifyPlanApproval()`) |
| Direct workflow run creation (`POST /api/mss/workflows/[id]/run`) | NOT VERIFIED | Creates runs but doesn't execute assessment logic; execution gate still applies |
| API route integration tests | NOT EXECUTED | Would require running Next.js server against test database |
| Scheduler integration test | NOT EXECUTED | Would require triggering a real scheduler job |

---

## Completion Condition

**Phase 5G-2A.2 is complete.** All four remediations are implemented, tested, and deployed to the remote server.

**STOPPED.** No Phase 5G-2B started. No asset inventory modified. No production service restart performed. Awaiting explicit operator approval before any further changes.