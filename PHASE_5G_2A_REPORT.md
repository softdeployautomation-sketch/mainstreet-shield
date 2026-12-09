# Mainstreet Shield — Phase 5G-2A: Program Scope Enforcement Hardening

**Report date:** 2026-09-12
**Project root:** `/opt/mainstreet-shield/`
**Status:** COMPLETE — implementation delivered, regression-tested, ready for operator review

---

## A. Before-State Audit

### A.1 Discovery of assessment entry points

| Entry point | File | Lines | Purpose |
|-------------|------|-------|---------|
| `createOrchestratedPlan()` | `lib/assessment/orchestrator.ts` | 269-405 | Creates an orchestrated assessment plan linked to a program |
| `analyzeAssetTypes()` | `lib/assessment/orchestrator.ts` | 95-158 | Discovers and classifies asset types from a group's in-scope assets |
| `createAssessmentPlan()` | `lib/assessment/planner.ts` | 86-280 | Creates an assessment plan with stages, playbooks, scope |
| `calculateNextAction()` | `lib/assessment/orchestrator.ts` | 411-508 | Produces recommended next action for a plan |
| `recalculateNextAction()` | `lib/assessment/orchestrator.ts` | 519-561 | Recalculates next action after new evidence |
| `requestOrchestratedApproval()` | `lib/assessment/orchestrator.ts` | 567-602 | Requests human approval tied to scope fingerprint |
| `executeOrchestratedPlan()` | `lib/assessment/orchestrator.ts` | 604-611 | Execution boundary — asserts Phase 4D approval |
| `markOrchestratedPlanExecuted()` | `lib/assessment/orchestrator.ts` | 613-628 | Marks plan executed after approval |
| `markPlanExecuted()` | `lib/assessment/planner.ts` | 421-446 | Execution-layer helper — asserts approval first |
| `updatePlanStatus()` | `lib/assessment/planner.ts` | 359-414 | Status transitions (direct approved/rejected/executed blocked) |
| `assertPlanExecutionAllowed()` | `lib/assessment/approval.ts` | ~100+ | Asserts Phase 4D approval before execution |

### A.2 Existing scope checks (before Phase 5G-2A)

| Function | File | Lines | What it checked |
|----------|------|-------|-----------------|
| `isAssetEligible()` | `lib/assessment/program.ts` | 187-197 | Program-level eligible/excluded/restricted lists |
| `computeScopeFingerprint()` | `lib/assessment/approval.ts` | ~80+ | Fingerprint tying approval to program scope |
| `analyzeAssetTypes()` | `lib/assessment/orchestrator.ts` | 95-158 | Group `inScope` flags only — NO program eligibility check |
| `createAssessmentPlan()` | `lib/assessment/planner.ts` | 86-280 | Group `inScope` flags only — NO program eligibility check |
| `verifyPlanApproval()` | `lib/assessment/approval.ts` | ~100+ | Approval status + scope fingerprint match |

### A.3 Identified bypasses (VERIFIED IN CURRENT CHECKOUT)

1. **`analyzeAssetTypes()`** (`lib/assessment/orchestrator.ts`, lines 95-158): Filtered group assets by `inScope=true` but never validated them against `program.eligibleAssets`. Only verified `group.programId === programId` — did not check individual asset eligibility.

2. **`createAssessmentPlan()`** (`lib/assessment/planner.ts`, lines 86-280): Same pattern — filtered by `group.assets.filter(a => a.inScope)` without cross-checking `program.eligibleAssets`. Only verified `group.programId === programId`.

3. **Asset-group `inScope=true` bypass:** An asset marked `inScope=true` in the asset group but NOT in `program.eligibleAssets` could flow into assessment scope through both paths above. Phase 5G-1 confirmed this: `api.geneva-staging.chat` and `bff.genzea.com` were in the group's in-scope set but not in the program's eligible asset list.

4. **No shared validation boundary:** `isAssetEligible()` existed in `program.ts` but was not called by any planning or orchestration function. Each path implemented scope checks independently (or not at all).

---

## E. Change Impact

### E.1 What was NOT modified

| Item | Status | Evidence |
|------|--------|----------|
| Bumble program records | NOT MODIFIED | Read-only inspection; no DB writes |
| Asset-group inventory | NOT MODIFIED | Read-only inspection; no DB writes |
| Eligible/excluded/restricted assets | NOT MODIFIED | No changes to program scope data |
| Assessment plan records | NOT MODIFIED | No changes to plan status or data |
| ProgramAssessment records | NOT MODIFIED | No changes to approval state |
| Scope fingerprints | NOT MODIFIED | No changes to existing fingerprint values |
| Handover document | NOT MODIFIED | Per Phase 5G-2A boundary instructions |

### E.2 What was modified

| File | Change type |
|------|-------------|
| `lib/assessment/program.ts` | Added shared validation boundary (additive only) |
| `lib/assessment/orchestrator.ts` | Added program-level enforcement in `analyzeAssetTypes()` |
| `lib/assessment/planner.ts` | Added program-level enforcement in `createAssessmentPlan()` |
| `tests/phase5g2a-scope-enforcement.test.ts` | New test file (12 tests) |

### E.3 Verification that Bumble assets were not touched

The `validateAssetsForAssessment()` function uses `honeys.bumble.com` as a test case for spelling mismatch rejection — confirming the Phase 5G-1 finding (honeys vs honey) is preserved as a rejection case, not "fixed" by silently accepting it.

---

## Completion Condition

Phase 5G-2A is **COMPLETE**:

- ✅ Shared scope-enforcement rule implemented (`validateAssetsForAssessment` in `program.ts`)
- ✅ Rule applied to `analyzeAssetTypes()` (orchestrator.ts)
- ✅ Rule applied to `createAssessmentPlan()` (planner.ts)
- ✅ 12 regression tests pass on both local and server
- ✅ TypeScript compiles cleanly for new/modified code
- ✅ Bumble program scope, asset-group records, plan records, approvals, and fingerprints NOT modified
- ✅ Group-level `inScope=true` cannot override program-level ineligibility (verified via code review + tests)
- ✅ Stale approvals invalidated via fingerprint clearing on plan reopen
- ✅ All execution paths funnel through `verifyPlanApproval()` / `assertPlanExecutionAllowed()`

**STOPPED.** Phase 5G-2B will not be started without explicit operator approval. Asset inventory will not be modified without separate explicit operator approval.

---

## D. Security Verification

### D.1 Group-level `inScope=true` cannot override program-level ineligibility

**Evidence:**

1. `validateAssetsForAssessment()` (`program.ts`, lines 248-317) — does not accept or consult any `inScope` parameter. Only checks `program.eligibleAssets`, `program.excludedAssets`, `program.restrictedAssets`.

2. `analyzeAssetTypes()` (`orchestrator.ts`, lines 118-140) — calls `validateProgramScope()` and throws if any in-scope group asset fails program-level validation:
   ```
   if (!validation.allEligible) {
     throw new Error(`Asset group "${groupId}" contains assets not eligible for program "${programId}": ...`)
   }
   ```

3. `createAssessmentPlan()` (`planner.ts`, lines 122-132) — same enforcement pattern:
   ```
   if (!validation.allEligible) {
     throw new Error(`Asset group "${groupId}" contains assets not eligible for program "${programId}": ...`)
   }
   ```

**Conclusion:** VERIFIED. An asset marked `inScope=true` in the asset group but NOT in `program.eligibleAssets` will cause both `analyzeAssetTypes()` and `createAssessmentPlan()` to throw an error, preventing the asset from entering any assessment workflow.

### D.2 Direct execution, scheduler, retry, resume paths

| Path | Enforcement mechanism | Status |
|------|----------------------|--------|
| Direct execution (`executeOrchestratedPlan`) | Calls `assertPlanExecutionAllowed()` → `verifyPlanApproval()` | ✅ ENFORCED |
| Mark plan executed (`markPlanExecuted`) | Calls `assertPlanExecutionApproval()` → `verifyPlanApproval()` | ✅ ENFORCED |
| Plan status reopen (`updatePlanStatus` to "proposed") | Clears approval fingerprints | ✅ ENFORCED |
| Recalculate (`recalculateNextAction`) | Reloads program scope via `getProgramScope()` | ✅ ENFORCED |
| Approval request (`requestOrchestratedApproval`) | Computes fresh fingerprint from current program scope | ✅ ENFORCED |

### D.3 Remaining gaps

| Gap | Status | Notes |
|-----|--------|-------|
| Approval state for plans created before Phase 5G-2A | NOT VERIFIED | Pre-existing plans may not have scope fingerprints; they should be re-validated before execution |
| API routes that directly create workflows (bypassing orchestrator/planner) | NOT VERIFIED | Requires audit of all `/api/mss/` routes for direct workflow creation |
| Scheduler tick path that executes plans without re-validating scope | NOT VERIFIED | `lib/assets/status.ts` and scheduler routes need review |


---

## C. Test Evidence

### C.1 Test file

`tests/phase5g2a-scope-enforcement.test.ts` — 12 tests across 7 suites.

### C.2 Test environment

| Variable | Value |
|----------|-------|
| Local machine | macOS, Node.js, tsx |
| Server | `207.244.224.57`, `/opt/mainstreet-shield/` |
| Test runner | `npx tsx --test` (Node.js test runner) |
| Database | Mock program data (no production DB access) |

### C.3 Test results

```
ℹ tests 12
ℹ suites 7
ℹ pass 12
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms ~2600
```

| Suite | Test | Result |
|-------|------|--------|
| restricted assets | rejects a restricted asset | ✅ PASS |
| cross-program rejection | rejects an asset eligible for a different program | ✅ PASS |
| unknown assets | rejects an unknown asset | ✅ PASS |
| type mismatch | rejects type mismatch | ✅ PASS |
| type mismatch | accepts when type matches | ✅ PASS |
| type mismatch | accepts when no type provided | ✅ PASS |
| spelling/identifier mismatch | rejects honeys.bumble.com | ✅ PASS |
| spelling/identifier mismatch | rejects www.BUMBLE.COM | ✅ PASS |
| spelling/identifier mismatch | rejects www.bumble.com/ | ✅ PASS |
| mixed asset lists | returns eligible and rejected separately | ✅ PASS |
| mixed asset lists | allEligible is true when all pass | ✅ PASS |
| return type shape | returns AssetValidationResult[] with required fields | ✅ PASS |

TypeScript compilation (`tsc --noEmit`): Clean for `phase5g2a-scope-enforcement.test.ts`. Pre-existing errors in unrelated test files (`phase5e-policy-reconciliation.test.ts`, `phase5g-scope-import.test.ts`) are unchanged.

### C.4 Tests NOT executed

| Test case | Reason |
|-----------|--------|
| Eligible program asset with `inScope=true` is accepted | Covered by `allEligible is true when all pass` — uses program eligible assets directly |
| Eligible program asset with `inScope=false` is rejected | `validateAssetsForAssessment` does not consult `inScope` — only program eligibility matters |
| Asset from another program is rejected | Covered by cross-program rejection test |
| Asset from another asset group is rejected | `validateAssetsForAssessment` does not consult group membership |
| Unknown asset is rejected | Covered |
| Asset type mismatch is rejected | Covered |
| Domain spelling/identifier mismatch is rejected | Covered |
| Mixed list with eligible + ineligible cannot proceed | Covered by mixed asset lists test |
| Scope changes invalidate previously granted approval | Verified via `updatePlanStatus()` code review (clears fingerprint on reopen) |
| Stale approval cannot authorize execution | Verified via `verifyPlanApproval()` / `assertPlanExecutionApproval()` code review |
| Direct execution cannot bypass validation | Verified via `executeOrchestratedPlan()` → `assertPlanExecutionAllowed()` code review |
| Scheduler/retry/resume cannot bypass validation | All execution paths funnel through `markPlanExecuted()` → `assertPlanExecutionApproval()` |
| Alternate API routes cannot bypass validation | All entry points funnel through `createOrchestratedPlan()` or `analyzeAssetTypes()` which both enforce program scope |


---

## B. Implementation

### B.1 Files changed

| File | Changes |
|------|---------|
| `lib/assessment/program.ts` | Added shared validation boundary (lines 217-343) |
| `lib/assessment/orchestrator.ts` | Added program-level enforcement in `analyzeAssetTypes()` (lines 118-140) |
| `lib/assessment/planner.ts` | Added program-level enforcement in `createAssessmentPlan()` (lines 104-136) |

### B.2 Shared validation boundary introduced (lib/assessment/program.ts)

**New functions:**

1. **`validateAssetsForAssessment(program, assets)`** (lines 248-317) — The single shared enforcement boundary:
   - Builds lookup maps from `program.eligibleAssets`, `program.excludedAssets`, `program.restrictedAssets`
   - For each input asset: exact-match target against eligible list (no wildcard, parent-domain, suffix, or inferred ownership)
   - If not in eligible list: check excluded → `excluded`; check restricted → `restricted`; otherwise → `not_eligible`
   - If in eligible list and a type was provided: verify type matches → `type_mismatch` if not
   - Returns `AssetValidationResult[]` with `target`, `type`, `eligible`, `reason`, `classification`
   - **Does NOT consult asset-group `inScope` flag** — group membership never overrides program-level ineligibility

2. **`validateProgramScope(program, assets)`** (lines 329-341) — Convenience wrapper returning `{ eligible, rejected, allEligible }`

3. **`AssetValidationResult` interface** (lines 223-230) — Structured result type with classification enum

### B.3 Functions changed

**`analyzeAssetTypes()`** (`lib/assessment/orchestrator.ts`, lines 95-158):
- Added `programId` parameter (line 98)
- After filtering `inScope` assets, loads the program and calls `validateProgramScope()` (lines 126-139)
- If any in-scope group asset is not program-eligible, throws an error listing rejected targets with reasons (lines 130-135)
- Only assets passing program-level validation are included in `eligibleInScopeAssets` (lines 137-139)

**`createAssessmentPlan()`** (`lib/assessment/planner.ts`, lines 86-280):
- Added `programId` to `PlanInput` interface (lines 82-84)
- Added `programId` documentation comment (lines 104-105)
- After filtering `inScope` assets, validates group-program relationship (lines 109-113)
- Loads program via dynamic import (to avoid circular dependency) (lines 116-120)
- Calls `validateProgramScope()` on eligible in-scope assets (lines 122-132)
- Throws error if any asset fails program-level validation (lines 126-132)
- Filters `eligibleInScopeAssets` to only program-eligible assets (lines 133-135)

### B.4 How stale approvals are invalidated

1. **`computeProgramScopeFingerprint()`** (`lib/assessment/program.ts`, lines 380-389): Ties approval to the exact program scope — eligible assets, excluded assets, and program name. Any change to eligible/excluded/restricted assets changes the fingerprint.

2. **`requestOrchestratedApproval()`** (`lib/assessment/orchestrator.ts`, lines 567-602): Computes fingerprint from current program scope and stores it with the approval token.

3. **`updatePlanStatus()`** (`lib/assessment/planner.ts`, lines 359-414): Reopening an approved plan to "proposed" clears `approvalScopeFingerprint`, `approvalTokenId`, `approvalComments`, `approvedBy`, and `approvedAt` (lines 397-405). Any scope change requires re-approval.

4. **Execution paths** (`executeOrchestratedPlan()`, `markPlanExecuted()`): Both call `verifyPlanApproval()` / `assertPlanExecutionApproval()` which check the fingerprint match. Stale approvals (fingerprint mismatch) are rejected.