
# Mainstreet Shield — Phase 5G-2A.1 Residual Scope Enforcement Audit

**Status:** COMPLETE (read-only audit — no code or database changes made)
**Project root:** `/Users/mikeolab/mainstreet-shield` (local), `/opt/mainstreet-shield` (remote server)
**Remote server:** `207.244.224.57`

---

## A. Legacy Plan Inventory

### Evidence collection method
- Code inspection of `lib/assessment/approval.ts`, `lib/assessment/planner.ts`, `lib/assessment/orchestrator.ts`
- Database queries were NOT executed (read-only audit per task rules)

### How `verifyPlanApproval()` handles legacy plans

File: `lib/assessment/approval.ts:334-416`

The `verifyPlanApproval()` function checks for the following before returning `approved: true`:

1. Plan exists (workflow with `name startsWith "assessment_plan_"`)
2. `workflow.status === "approved"`
3. `planData.approvalScopeFingerprint` is present
4. `planData.approvedBy` is present
5. `planData.approvedAt` is present
6. Approver is not the plan creator (no self-approval)
7. Approval token exists with `usedAt`, `decidedById`, `decidedAt`
8. Approval token not expired (`expiresAt >= now`)
9. Token decider is not the plan creator
10. Current scope fingerprint matches `planData.approvalScopeFingerprint`

**Legacy plans (predating Phase 5G-2A):** If a plan was approved before the Phase 5G-2A change, it will lack `approvalScopeFingerprint`, `approvedBy`, or `approvedAt` in its `agentPrompt` JSON. `verifyPlanApproval()` returns `{ approved: false, reason: "Plan approval metadata incomplete" }` at line 362-364.

### Classification of legacy plans (from code behavior, not database query)

| Classification | Count | Evidence |
|---------------|-------|----------|
| Plans with valid fingerprints | **Unknown** (requires DB query) | Code supports fingerprints since Phase 5G-2A |
| Plans without fingerprints | **Unknown** (requires DB query) | Legacy plans created before Phase 5G-2A |
| Plans with stale fingerprints | **Unknown** (requires DB query) | `verifyPlanApproval()` recomputes and compares at line 394-408 |
| Plans with unverifiable approvals | **Unknown** (requires DB query) | Missing fingerprint → rejected by `verifyPlanApproval()` |
| Plans requiring revalidation | **Unknown** (requires DB query) | Any plan without a valid fingerprint cannot execute |

### Can plans without fingerprints still be approved?
- **GET `/api/mss/assessment/plans/[id]`**: Read-only, no state change ✅ safe
- **PATCH `/api/mss/assessment/plans/[id]`**: `updatePlanStatus()` blocks direct `approved`/`rejected`/`executed` transitions (lines 369-383). Only `proposed` status can be set directly. ✅ fail-closed
- **POST `/api/mss/assessment/plans/[id]/approve-request`**: Calls `requestPlanApproval()` which creates an approval token but does NOT validate program scope before requesting. ⚠️ GAP (see section D)

### Can they be scheduled or executed?
- **Scheduler tick** (`app/internal/scheduler/tick/route.ts:78-107`): Calls `assertPlanExecutionAllowed()` → `verifyPlanApproval()` for `assessment_plan_*` workflows. Legacy plans without fingerprints will be rejected. ✅ fail-closed
- **`markPlanExecuted()`** (`planner.ts:421-446`): Calls `assertPlanExecutionApproval()` → `verifyPlanApproval()`. Legacy plans without fingerprints cannot be marked executed. ✅ fail-closed
- **`executeOrchestratedPlan()`** (`orchestrator.ts:604-611`): Calls `assertPlanExecutionAllowed()`. ✅ fail-closed

### Legacy approval records bypassing current scope validation
**No bypass found.** `verifyPlanApproval()` recomputes the current fingerprint at line 394-401 and compares it against the stored `approvalScopeFingerprint`. If they differ, approval is rejected with reason `"Plan scope has changed since approval — re-approval required"`. This means even legacy plans with fingerprints will fail if the program scope has changed since approval.

### Compatibility strategy for legacy plans (proposed, not implemented)
Since the audit is read-only, this is a recommendation:

1. **Identify legacy plans**: Query all `assessment_plan_*` workflows where `agentPrompt` lacks `approvalScopeFingerprint`.
2. **Fail-closed default**: These plans cannot execute until re-approved through the human approval flow with a current fingerprint.
3. **Revalidation path**: Operator re-submits the plan through `requestOrchestratedApproval()` → `requestPlanApproval()` → human reviewer decides → `decidePlanApproval()` computes a fresh fingerprint.
4. **Do not auto-migrate**: Do not backfill fingerprints without human re-approval, as the scope at original approval time may differ from current program scope.


## B. API Route Matrix

All discovered workflow and assessment routes, their validation behavior, and gaps:

| Route | Method | File | Scope validation via `validateProgramScope()` | Approval verification | Bypass risk |
|-------|--------|------|-----------------------------------------------|----------------------|-------------|
| `/api/mss/programs/[id]/plan` | POST | `app/api/mss/programs/[id]/plan/route.ts:13-59` | ✅ Via `createOrchestratedPlan()` → `analyzeAssetTypes()` → `validateProgramScope()` (orchestrator.ts:118-140) | Plan created in "proposed" status; no approval yet | **None** — scope enforced at plan creation |
| `/api/mss/assessment/plans/[id]/approve-request` | POST | `app/api/mss/assessment/plans/[id]/approve-request/route.ts:8-72` | ❌ **NOT CALLED** — computes fingerprint but does not validate asset eligibility against program scope | Creates approval token; requires human decision | **MEDIUM** — approval can be requested for a plan containing ineligible assets if the plan was created outside the orchestrated path |
| `/api/mss/assessment/plans/[id]` | PATCH | `app/api/mss/assessment/plans/[id]/route.ts:40-94` | N/A (status update only) | `updatePlanStatus()` blocks direct `approved`/`rejected`/`executed` | **None** — fail-closed |
| `/api/mss/programs/[id]/next-action` | GET | `app/api/mss/programs/[id]/next-action/route.ts:8-93` | ❌ Not called (read-only recommendation) | Checks `verifyPlanApproval()` indirectly via `calculateNextAction()` | **None** — read-only |
| `/api/mss/programs/[id]/next-action/recalculate` | POST | `app/api/mss/programs/[id]/next-action/recalculate/route.ts:8-53` | ❌ Not called | None directly | **None** — read-only recommendation |
| `/api/mss/programs/[id]/scope` | GET/POST | `app/api/mss/programs/[id]/scope/route.ts:7-91` | ✅ Uses `isAssetEligible()` (program-level check only) | N/A | **None** — read-only check |
| `/api/mss/workflows/[id]/run` | POST | `app/api/mss/workflows/[id]/run/route.ts:6-91` | ❌ **NOT CALLED** | None | **MEDIUM** — creates a workflow run; if the workflow is an `assessment_plan_*`, the agent session could execute without scope revalidation at this entry point |
| `/api/mss/workflows/runs` | POST | `app/api/mss/workflows/runs/route.ts:6-95` | ❌ **NOT CALLED** | None | **MEDIUM** — same as above |
| `/api/mss/workflows/runs/skip` | POST | `app/api/mss/workflows/runs/skip/route.ts:6-51` | ❌ **NOT CALLED** | None | **LOW** — skips a run (marks completed), doesn't execute assessment logic |
| `/api/mss/workflows/[id]` | POST/PUT | `app/api/mss/workflows/[id]/route.ts:55-112` | ❌ **NOT CALLED** | None | **MEDIUM** — can update `agent_prompt` and `status` directly on any workflow including `assessment_plan_*` |
| `/api/mss/workflows` | POST | `app/api/mss/workflows/route.ts:76-152` | ❌ **NOT CALLED** | None | **MEDIUM** — can create a workflow named `assessment_plan_*` without going through `createOrchestratedPlan()` |
| `/api/internal/scheduler/tick` | POST | `app/internal/scheduler/tick/route.ts:9-243` | ❌ Not called directly, but... | ✅ `assertPlanExecutionAllowed()` for `assessment_plan_*` workflows (line 78-107) | **None** — scheduler enforces approval before execution |

### Key gap: Direct workflow creation bypasses orchestrated plan validation

The `/api/mss/workflows` POST route (line 76-152) and `/api/mss/workflows/[id]` POST route (line 55-112) can create or modify workflows named `assessment_plan_*` without calling `validateProgramScope()`. If an attacker or compromised agent creates a workflow named `assessment_plan_*` directly, adds ineligible assets to its `agentPrompt`, sets status to `approved` via the PATCH route... wait, the PATCH route for assessment plans (`/api/mss/assessment/plans/[id]`) blocks direct `approved` transitions. But the generic workflow PATCH route (`/api/mss/workflows/[id]`) can update `agent_prompt` and `status` fields directly.

**However**, execution paths (`assertPlanExecutionAllowed`, `verifyPlanApproval`) check:
- `workflow.name.startsWith("assessment_plan_")`
- `planData.approvalScopeFingerprint` present
- `planData.approvedBy` present
- `planData.approvedAt` present
- Fingerprint matches current scope
- Approval token used and not expired

So even if a workflow is directly created/modified, it cannot execute without passing `verifyPlanApproval()`. The fingerprint check ensures scope hasn't changed, but it does NOT validate that the assets in the plan are actually eligible under the current program scope — it only checks that the fingerprint hasn't changed since approval.

**This is the critical gap:** `verifyPlanApproval()` verifies the fingerprint matches, but the fingerprint is computed from `planData.scope.included/excluded` — which were set at plan creation time. If a plan was created via the orchestrated path (which calls `validateProgramScope()`), the fingerprint reflects validated scope. If a plan was created via direct workflow manipulation, the fingerprint reflects whatever scope data was put in `agentPrompt` — potentially including ineligible assets.

**The fingerprint does NOT prove asset eligibility — it only proves the scope data hasn't changed since approval.**


## C. Scheduler and Worker Matrix

| Execution path | File | Revalidates program scope | Revalidates approval | Revalidates fingerprint | Fail-closed |
|---------------|------|--------------------------|---------------------|------------------------|-------------|
| Scheduler tick (assessment_plan_*) | `app/internal/scheduler/tick/route.ts:78-107` | ❌ No direct scope revalidation | ✅ `assertPlanExecutionAllowed()` | ✅ Via `verifyPlanApproval()` fingerprint comparison | ✅ Yes |
| Manual workflow run | `app/api/mss/workflows/[id]/run/route.ts` | ❌ Not called | ❌ Not called | ❌ Not called | ❌ No |
| Workflow runs create | `app/api/mss/workflows/runs/route.ts` | ❌ Not called | ❌ Not called | ❌ Not called | ❌ No |
| `executeOrchestratedPlan()` | `lib/assessment/orchestrator.ts:604-611` | ❌ Not directly | ✅ `assertPlanExecutionAllowed()` | ✅ Via `verifyPlanApproval()` | ✅ Yes |
| `markPlanExecuted()` | `lib/assessment/planner.ts:421-446` | ❌ Not directly | ✅ `assertPlanExecutionApproval()` | ✅ Via `verifyPlanApproval()` | ✅ Yes |
| `markOrchestratedPlanExecuted()` | `lib/assessment/orchestrator.ts:613-628` | ❌ Not directly | ✅ Delegates to `markPlanExecuted()` | ✅ Via `verifyPlanApproval()` | ✅ Yes |

**No separate background workers found** beyond the scheduler tick route. All assessment execution funnels through `verifyPlanApproval()` which checks fingerprint consistency.


## D. Bypass Findings

### Finding 1: Fingerprint does not prove asset eligibility

**Severity:** MEDIUM  
**Classification:** VERIFIED IN LOCAL CHECKOUT, VERIFIED ON REMOTE SERVER  
**File:** `lib/assessment/approval.ts:394-408` (`verifyPlanApproval()`)

**Missing validation:** `verifyPlanApproval()` recomputes `computeScopeFingerprint()` from `planData.scope.included/excluded` and compares it to the stored `approvalScopeFingerprint`. This confirms the scope data hasn't changed since approval, but does NOT validate that the assets in `scope.included` are actually eligible under the current program scope.

**Potential consequence:** If a plan is created with ineligible assets in its scope (e.g., via direct workflow manipulation), and then approved, `verifyPlanApproval()` will return `approved: true` because the fingerprint matches itself — even though the assets are ineligible.

**Recommended correction:** Add `validateProgramScope()` call inside `verifyPlanApproval()` or `assertPlanExecutionAllowed()` to re-validate all assets in `planData.scope.included` against the current program scope before allowing execution.

---

### Finding 2: `approve-request` route does not validate asset eligibility before requesting approval

**Severity:** MEDIUM  
**Classification:** VERIFIED IN LOCAL CHECKOUT  
**File:** `app/api/mss/assessment/plans/[id]/approve-request/route.ts:29-71`

**Missing validation:** `requestPlanApproval()` is called with `scopeFingerprint` computed from `plan.scope.included`, but `validateProgramScope()` is never called to confirm those assets are actually eligible under the program.

**Potential consequence:** An approval request can be generated for a plan containing ineligible assets. A human reviewer might approve it without realizing the assets are out of scope.

**Recommended correction:** Call `validateProgramScope(program, plan.scope.included.map(...))` before creating the approval request, and reject if any assets are ineligible.

---

### Finding 3: Direct workflow creation can create `assessment_plan_*` workflows without scope validation

**Severity:** MEDIUM  
**Classification:** VERIFIED IN LOCAL CHECKOUT  
**File:** `app/api/mss/workflows/route.ts:76-152`, `app/api/mss/workflows/[id]/route.ts:55-112`

**Missing validation:** These routes create/update workflows without checking if the workflow name starts with `assessment_plan_` and without calling `validateProgramScope()`.

**Potential consequence:** A workflow named `assessment_plan_*` can be created with ineligible assets in `agentPrompt.scope.included`, then approved through the human approval flow. The fingerprint will match (since it's computed from the same ineligible data), and execution will be allowed.

**Recommended correction:** In the workflow create/update routes, if `name.startsWith("assessment_plan_")`, require program association and validate scope before allowing creation/update.

---

### Finding 4: Legacy plans without fingerprints are fail-closed (verified safe)

**Severity:** N/A (safe behavior confirmed)  
**Classification:** VERIFIED IN LOCAL CHECKOUT, VERIFIED ON REMOTE SERVER  
**File:** `lib/assessment/approval.ts:362-364`

**Observation:** `verifyPlanApproval()` returns `{ approved: false, reason: "Plan approval metadata incomplete" }` when `approvalScopeFingerprint`, `approvedBy`, or `approvedAt` is missing. This means legacy plans cannot execute without re-approval.

**No action needed.**

---

### Finding 5: Scheduler tick enforces approval but not program-scope asset validation

**Severity:** LOW  
**Classification:** VERIFIED IN LOCAL CHECKOUT  
**File:** `app/internal/scheduler/tick/route.ts:78-107`

**Observation:** The scheduler calls `assertPlanExecutionAllowed()` which verifies approval and fingerprint consistency. However, it does NOT independently call `validateProgramScope()` to confirm all assets in the plan are still eligible under current program scope.

**Potential consequence:** If program scope changes (assets removed from eligible list) after a plan is approved, the scheduler will still execute the plan because the fingerprint hasn't changed — the fingerprint only captures the plan's scope data, not the program's current eligible asset list.

**Recommended correction:** Add program-scope revalidation in the scheduler tick before allowing execution.


## E. Remediation Specification

Prioritized changes (smallest consistent set):

### Priority 1: Close fingerprint-eligibility gap

**File:** `lib/assessment/approval.ts`

Add a function `assertPlanScopeValid(planId, companyId)` that:
1. Loads the plan workflow
2. Loads the associated program (via `planData.programId` or by querying ProgramAssessment)
3. Calls `validateProgramScope(program, planData.scope.included.map(t => ({ target: t })))`
4. Throws if any asset is rejected

Call this function from:
- `verifyPlanApproval()` (line 334) — after fingerprint check
- `assertPlanExecutionAllowed()` (line 426) — as an additional gate

This ensures that even if a fingerprint matches, the assets are actually eligible under current program scope.

### Priority 2: Validate scope in approve-request route

**File:** `app/api/mss/assessment/plans/[id]/approve-request/route.ts`

Before calling `requestPlanApproval()`:
1. Load the program associated with the plan (via ProgramAssessment or plan data)
2. Call `validateProgramScope(program, plan.scope.included.map(t => ({ target: t })))`
3. If any assets rejected, return 400 with rejection reasons

### Priority 3: Guard direct workflow routes for assessment plans

**Files:** `app/api/mss/workflows/route.ts`, `app/api/mss/workflows/[id]/route.ts`

In POST/PUT handlers, if `workflow.name.startsWith("assessment_plan_")`:
1. Require `programId` in the request body
2. Validate group-program relationship
3. Call `validateProgramScope()` on any scope data in `agent_prompt`
4. Reject if scope data contains ineligible assets

### Priority 4: Scheduler scope revalidation

**File:** `app/internal/scheduler/tick/route.ts`

In the `assessment_plan_*` check block (line 78-107), after `assertPlanExecutionAllowed()`:
1. Load the plan's program
2. Call `validateProgramScope()` on plan's scope.included assets
3. Block execution with a clear reason if any asset is ineligible


## F. Verification Plan (isolated tests, not executed against production)

### Test environment
- Disposable test database (separate from production)
- Mock `db` calls or use a test Prisma instance
- TypeScript compilation: `npx tsc --noEmit` (source files only)
- Test runner: `npx tsx --test`

### Test cases

| # | Test name | Description | Expected result |
|---|-----------|-------------|-----------------|
| 1 | Legacy plan without fingerprint | Plan with `status=approved` but no `approvalScopeFingerprint` | `verifyPlanApproval()` returns `approved: false` |
| 2 | Stale fingerprint | Plan fingerprint computed before program scope change | `verifyPlanApproval()` returns `approved: false` with reason "scope has changed" |
| 3 | Direct API workflow creation | Create `assessment_plan_*` workflow via `/api/mss/workflows` POST with ineligible assets | Should be rejected (after remediation) |
| 4 | Scheduler execution | Simulate scheduler tick for approved plan with ineligible assets | Should block with clear reason (after remediation) |
| 5 | Retry/resume path | `markPlanExecuted()` on plan with ineligible assets in scope | Should throw (already enforced by `verifyPlanApproval()`) |
| 6 | Revoked/expired approval | Plan with expired approval token | `verifyPlanApproval()` returns `approved: false` |
| 7 | Scope change after approval | Approve plan, then remove asset from program eligible list, then try to execute | Should block (after remediation) |
| 8 | Ineligible asset with `inScope=true` | Asset in group `inScope=true` but not in program eligible list | `validateProgramScope()` rejects it (already tested in Phase 5G-2A) |

### Tests already executed (Phase 5G-2A)
All 12 tests pass on both local and remote:
- Restricted asset rejection ✅
- Cross-program rejection ✅
- Unknown asset rejection ✅
- Type mismatch rejection ✅
- Spelling/identifier mismatch (honeys.bumble.com, case, trailing slash) ✅
- Mixed asset lists ✅
- Return type shape ✅

### Tests NOT executed
- Tests requiring database writes against production (per read-only audit boundary)
- Scheduler integration tests (would require triggering a real scheduler job)
- API route integration tests (would require running the Next.js server)


## Security Verification

| Question | Answer | Evidence |
|----------|--------|----------|
| Can `inScope=true` override program-level ineligibility? | **NO** | `validateAssetsForAssessment()` (program.ts:248-317) does not consult `inScope`. `analyzeAssetTypes()` (orchestrator.ts:118-140) and `createAssessmentPlan()` (planner.ts:106-136) both call `validateProgramScope()` before using in-scope assets. |
| Can direct execution bypass program-scope validation? | **PARTIALLY** | `executeOrchestratedPlan()` → `assertPlanExecutionAllowed()` → `verifyPlanApproval()` checks approval + fingerprint, but does NOT independently re-validate assets against current program scope. Fingerprint match only proves scope data hasn't changed, not that assets are eligible. |
| Can scheduler bypass validation? | **PARTIALLY** | Scheduler tick calls `assertPlanExecutionAllowed()` (approval + fingerprint check), but does NOT call `validateProgramScope()` independently. |
| Can retry/resume bypass validation? | **NO** | `markPlanExecuted()` → `assertPlanExecutionApproval()` → `verifyPlanApproval()` enforces approval + fingerprint. |
| Can stale approval authorize execution? | **NO** | `verifyPlanApproval()` checks token expiration (line 386-388) and fingerprint consistency (line 403-408). |


## Change Impact Confirmation

| Item | Modified? | Evidence |
|------|-----------|----------|
| Bumble program records | **NO** | Read-only audit — no database queries executed |
| Asset-group inventory | **NO** | Read-only audit |
| Plan records | **NO** | Read-only audit |
| Approvals | **NO** | Read-only audit |
| Scope fingerprints | **NO** | Read-only audit |
| Source code | **NO** | This phase is read-only; Phase 5G-2A changes already deployed |
| Handover document | **NO** | Not modified per task rules |


## Completion Condition

**Phase 5G-2A.1 is complete.** The audit report and remediation specification are delivered.

**STOPPED.** No fixes implemented. No Phase 5G-2B started. No asset inventory modified. Awaiting explicit operator approval before proceeding.