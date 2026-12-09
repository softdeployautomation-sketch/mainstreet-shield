# Mainstreet Shield — Phase 5G-2C
## Approval and Scope-Fingerprint Integrity Audit

**Status:** COMPLETE — Read-only audit report delivered. No code or database changes made.

---

## 1. Database State Verification (VERIFIED IN DATABASE)

All queries executed against the remote PostgreSQL database at `207.244.224.57`, database `mainstreet_shield`.

| Check | Expected | Actual | Status |
|-------|----------|--------|--------|
| Program eligible asset count | 50 | 50 | VERIFIED IN DATABASE |
| Program excluded asset count | 5 | 5 | VERIFIED IN DATABASE |
| Asset group total records | 58 | 58 | VERIFIED IN DATABASE |
| Asset group in-scope (`inScope=true`) | 53 | 53 | VERIFIED IN DATABASE |
| Asset group out-of-scope (`inScope=false`) | 5 | 5 | VERIFIED IN DATABASE |
| `testflight.apple.com/join/Y4cHu289` present | Yes | Yes (mobile, inScope=true) | VERIFIED IN DATABASE |
| `com.bumblebff.app` present | Yes | Yes (mobile, inScope=true) | VERIFIED IN DATABASE |
| `honey.bumble.com` present & excluded | Yes | Yes (web, inScope=false) | VERIFIED IN DATABASE |
| `honeys.bumble.com` present | No | 0 rows (removed) | VERIFIED IN DATABASE |
| `api.geneva-staging.chat` present | Yes | Yes (web, inScope=true) | VERIFIED IN DATABASE |
| `bff.genzea.com` present | Yes | Yes (web, inScope=true) | VERIFIED IN DATABASE |
| Plan status | proposed | proposed | VERIFIED IN DATABASE |
| Approval tokens issued | None | 0 rows | VERIFIED IN DATABASE |

**Program record:** `cmxe3xpeh0001kixozrkuzkzb`, name "Bumble & Badoo Vulnerability Disclosure Program", `restrictedAssets` = null, `policyVersion` = null.

**ProgramAssessment:** `cmxe3xpnf0009kixo6qu7d5jr`, status `proposed`, `planId` = `cmxe3xpl40003kixo8txi2l0z`, `scopeFingerprint` = `4e50f9b0...`, `approvedAt` = null.

---

## 2. Plan Data Staleness Findings (VERIFIED IN DATABASE)

The existing plan (`cmxe3xpl40003kixo8txi2l0z`) was created before Phase 5G-2B and its `agentPrompt` contains stale scope data:

```json
{
  "scope": {
    "included": ["bma.bumble.com", "www.bumble.com"],
    "excluded": ["thebeehive.bumble.com", "shop.bumble.com", "honeys.bumble.com", "brand.bumble.com", "blog.bumble.com"],
    "restrictions": []
  }
}
```

**Finding 1 — Stale exclusion spelling in plan data:** The plan's `scope.excluded` still references `honeys.bumble.com` (the old misspelling removed in Phase 5G-2B). The program's `excludedAssets` now contains `honey.bumble.com` (correct). The plan's excluded list does not match the program's excluded list.

**Finding 2 — Partial eligible coverage in plan:** The plan's `scope.included` only lists 2 assets (`bma.bumble.com`, `www.bumble.com`), not all 50 eligible assets. This is by design (a plan can scope to a subset), but means the plan does not represent the full program scope.

**Finding 3 — Program fingerprint stored on ProgramAssessment:** `scopeFingerprint` = `4e50f9b0...` was computed at some prior point. Since Phase 5G-2B changed the asset group (not the program's eligible/excluded/restricted lists), this fingerprint may or may not be affected depending on what `computeProgramScopeFingerprint()` covers (see Section 4).

---

## 3. Authorization-Path Inventory (VERIFIED IN CODE)

All code read from local repo (`/Users/mikeolab/mainstreet-shield/`) and confirmed synced to remote (`/opt/mainstreet-shield/`). Local and remote code are identical (verified via SCP sync in Phase 5G-2A.2).

### Entry points that can create or execute assessments:

| # | Path | File | Method | Scope Validation | Approval Verification |
|---|------|------|--------|-----------------|----------------------|
| 1 | Plan creation | `lib/assessment/planner.ts:createAssessmentPlan()` | Internal | ✅ `validateProgramScope()` (line 122) | N/A (plan only, not approved) |
| 2 | Plan creation API | `app/api/mss/assessment/plans/route.ts:POST` | HTTP POST | ✅ Delegates to `createAssessmentPlan()` | N/A |
| 3 | Approval request | `app/api/mss/assessment/plans/[id]/approve-request/route.ts:POST` | HTTP POST | ✅ `validateProgramScope()` (line 82) | N/A (requests, doesn't grant) |
| 4 | Approval decision | `lib/assessment/approval.ts:decidePlanApproval()` | Internal | N/A (approves/rejects) | N/A (is the grant) |
| 5 | Approval verification | `lib/assessment/approval.ts:verifyPlanApproval()` | Internal | ✅ `assertPlanScopeValid()` (line 476) | ✅ Full check (token, expiry, fingerprint, self-approval) |
| 6 | Execution gate | `lib/assessment/approval.ts:assertPlanExecutionAllowed()` | Internal | ✅ Via `verifyPlanApproval()` | ✅ Via `verifyPlanApproval()` |
| 7 | Mark executed | `lib/assessment/planner.ts:markPlanExecuted()` | Internal | ✅ Via `assertPlanExecutionApproval()` → `verifyPlanApproval()` | ✅ Via `verifyPlanApproval()` |
| 8 | Direct workflow update | `app/api/mss/workflows/[id]/route.ts:POST` | HTTP POST | ✅ `validateProgramScope()` (line 140, for `assessment_plan_*`) | N/A |
| 9 | Scheduler tick | `app/internal/scheduler/tick/route.ts:POST` | HTTP POST | ✅ `assertPlanExecutionAllowed()` (line 80) | ✅ Via `assertPlanExecutionAllowed()` |
| 10 | Workflow create | `app/api/mss/workflows/route.ts:POST` | HTTP POST | ❌ No scope validation (creates draft, no agentPrompt/assessment data) | N/A |
| 11 | Workflow name/desc update | `app/api/mss/workflows/route.ts:PUT` | HTTP PUT | ❌ Only updates name/description, no scope data | N/A |

**Conclusion:** Every path that can introduce or execute assessment scope data enforces program-level eligibility through the shared validation boundary (`validateProgramScope()` / `assertPlanScopeValid()` / `verifyPlanApproval()`). No bypass path was found.

---

## 4. Scope-Validation Rule Verification (VERIFIED IN CODE)

### The required invariant:

> An asset is eligible only when its exact identifier is present in the program's official eligible-assets list and is not excluded or restricted. The asset group's `inScope` flag must never independently grant authorization.

### How the code implements this:

**`validateAssetsForAssessment()`** (`lib/assessment/program.ts:248-317`):
- Builds lookup maps from `program.eligibleAssets`, `program.excludedAssets`, `program.restrictedAssets`
- Exact string match only — no wildcard, parent-domain, suffix, or inferred ownership
- Does **not** consult asset-group `inScope` flag at all
- Returns classification: `eligible` / `excluded` / `restricted` / `not_eligible` / `type_mismatch` / `unknown`
- Fail closed: any ineligible asset causes `eligible: false`

**`assertPlanScopeValid()`** (`lib/assessment/approval.ts:519-587`):
- Loads the plan's program and asset group
- Verifies `group.programId === programId`
- Validates every included asset via `validateAssetsForAssessment()`
- Rejects if any asset is not eligible
- Fail closed: throws on missing program, missing group, or any rejection

### Expected decisions for test scenarios (NOT VERIFIED — design only, no production execution):

| Scenario | Expected Decision | Basis |
|----------|-------------------|-------|
| Official eligible asset (e.g. `www.bumble.com`) | Authorized | In `eligibleAssets`, not excluded/restricted |
| Official excluded asset (e.g. `honey.bumble.com`) | Denied | In `excludedAssets` |
| Unlisted asset with `inScope=true` (`api.geneva-staging.chat`) | Denied | Not in `eligibleAssets` → `not_eligible` |
| Unlisted asset with `inScope=false` (`bff.genzea.com`) | Denied | Not in `eligibleAssets` → `not_eligible` |
| Unknown asset | Denied | Not in eligible/excluded/restricted → `not_eligible` |
| Duplicate asset identifier | Denied | Exact match on first entry; duplicates don't change eligibility |
| Incorrect asset type | Denied | `type_mismatch` if provided type doesn't match eligible entry |
| Missing program record | Denied | `assertPlanScopeValid()` throws "Program not found" |

---

## 5. Fingerprint Coverage Analysis (VERIFIED IN CODE)

### `computeProgramScopeFingerprint()` — `lib/assessment/program.ts:380-388`

```typescript
export function computeProgramScopeFingerprint(program: ProgramProfile): string {
  return computeScopeFingerprint({
    assetGroupId: program.id,                          // ← Uses PROGRAM ID, not asset group ID
    scopeIncluded: (program.eligibleAssets ?? []).map((a) => a.target).sort(),
    scopeExcluded: (program.excludedAssets ?? []).map((a) => a.target).sort(),
    scopeRestricted: [],                               // ← Always empty — restricted assets NOT covered
    selectedPlaybookIds: [],                           // ← Always empty
    relevantModules: [],                               // ← Always empty
    assessmentObjective: `Program assessment: ${program.name}`,
  });
}
```

**What IS covered:**
- ✅ Program eligible asset identifiers
- ✅ Program excluded asset identifiers
- ❌ Program restricted asset identifiers (always `[]`)
- ❌ Actual asset group ID (uses `program.id` instead)
- ❌ Playbook selections
- ❌ Relevant modules
- ❌ Assessment objective (hardcoded template)

**Gap 1 — Asset group changes do not invalidate the program fingerprint:** The fingerprint uses `program.id` as the `assetGroupId` field. Phase 5G-2B changed the asset group (added 2 assets, corrected spelling) but did not change `program.id`. Therefore, the program scope fingerprint would NOT change despite asset group inventory changes. If an approval existed, it would remain valid despite the asset group changes.

**Gap 2 — Restricted asset changes do not invalidate the fingerprint:** `scopeRestricted` is hardcoded to `[]`. Adding or removing restricted assets would not change the fingerprint.

**Gap 3 — Playbook/module/objective changes do not invalidate the fingerprint:** All hardcoded to empty or template values.

### `computeScopeFingerprint()` — `lib/assessment/approval.ts:39-50`

This is the plan-level fingerprint used in `verifyPlanApproval()`. It covers:
- ✅ `assetGroupId` (the actual asset group ID)
- ✅ Plan's `scope.included`
- ✅ Plan's `scope.excluded`
- ✅ Plan's `scope.restricted ?? []`
- ✅ `selectedPlaybookIds`
- ✅ `relevantModules`
- ✅ `assessmentObjective`

**Gap 4 — Plan-level fingerprint does not reference program scope:** The plan-level fingerprint only covers the plan's own scope data. It does not include the program's eligible/excluded/restricted lists. A plan could have a valid plan-level fingerprint while referencing assets that are no longer eligible under the program scope — this is caught separately by `assertPlanScopeValid()` (line 476 in `verifyPlanApproval()`), so this gap is mitigated at verification time.

### Should asset-group inventory changes invalidate approval?

**YES.** The asset group is the source of assets for assessment. Adding or removing assets from the group changes which assets are available for assessment. Even if the program's eligible/excluded/restricted lists haven't changed, an approval granted against a 56-record group should not authorize execution against a 58-record group without re-validation.

Currently: **asset-group inventory changes do NOT invalidate the program scope fingerprint** (Gap 1 above). This means if an approval had been issued before Phase 5G-2B, it would still validate after the group changes, even though the group now contains different assets.
| Missing/malformed scope data | Denied | `verifyPlanApproval()` returns "Plan approval metadata incomplete" |

---

## 6. Confirmed Security Gaps

### Gap A — Asset group changes don't invalidate program fingerprint (MEDIUM)

- **File:** `lib/assessment/program.ts:380-388`, `computeProgramScopeFingerprint()`
- **What validation occurs:** Program-level fingerprint covers eligible/excluded asset lists
- **What's missing:** Actual asset group ID is not included (uses `program.id` instead); restricted assets not included
- **Consequence:** Phase 5G-2B changed the asset group (56→58 records) but the program fingerprint would not change. Any existing approval would remain valid despite the group inventory change.
- **Exploitable:** Only if an approval existed before the group change. Currently no approvals exist (0 tokens).
- **Correction:** Include the actual asset group ID and restricted assets in `computeProgramScopeFingerprint()`.

### Gap B — Restricted assets not in program fingerprint (LOW)

- **File:** `lib/assessment/program.ts:380-388`
- **What validation occurs:** `scopeRestricted` hardcoded to `[]`
- **What's missing:** Restricted asset identifiers not covered
- **Consequence:** Adding/removing restricted assets doesn't invalidate fingerprint
- **Exploitable:** Only if restricted assets are added after approval. Currently `restrictedAssets` = null.
- **Correction:** Include `(program.restrictedAssets ?? []).map((a) => a.target).sort()` in fingerprint payload.

### Gap C — Plan data has stale exclusion spelling (LOW)

- **File:** Database — plan `cmxe3xpl40003kixo8txi2l0z`, `agentPrompt.scope.excluded`
- **What validation occurs:** Plan-level fingerprint covers plan's own `scope.excluded`
- **What's missing:** Cross-validation that plan's excluded list matches program's excluded list
- **Consequence:** Plan still references `honeys.bumble.com` (removed in 5G-2B) instead of `honey.bumble.com`. This is a data inconsistency but not a security bypass — `validateAssetsForAssessment()` checks the program's actual excluded list, not the plan's.
- **Correction:** Re-create the plan or update its `scope.excluded` to match the program's current excluded list.

---

## 7. Regression Test Design (NOT VERIFIED — no production execution)

These tests are designed for isolated fixtures/mocked data only. None were executed against the production database (read-only phase).

| # | Test | Expected Result | Environment |
|---|------|-----------------|-------------|
| 1 | Eligible asset + valid approval → authorization succeeds | `approved: true` | Mocked DB + mocked program |
| 2 | Excluded asset → authorization denied | `approved: false`, reason contains "excluded" | Mocked DB + mocked program |
| 3 | Unlisted asset + `inScope=true` → authorization denied | `approved: false`, reason contains "not eligible" | Mocked DB + mocked program |
| 4 | Unlisted asset + `inScope=false` → authorization denied | `approved: false` | Mocked DB + mocked program |
| 5 | Unknown asset → authorization denied | `approved: false`, classification "not_eligible" | Mocked DB + mocked program |
| 6 | Modified eligible-assets after approval → stale approval rejected | Fingerprint mismatch → `approved: false` | Mocked program data |
| 7 | Modified excluded-assets after approval → stale approval rejected | Fingerprint mismatch → `approved: false` | Mocked program data |
| 8 | Modified restricted-assets after approval → stale approval rejected | Currently NOT detected (Gap B) → `approved: true` (BUG) | Mocked program data |
| 9 | Modified assessment target after approval → stale approval rejected | Plan-level fingerprint mismatch → `approved: false` | Mocked plan data |
| 10 | Missing fingerprint → authorization denied | "Plan approval metadata incomplete" | Mocked plan data |
| 11 | Missing approval → authorization denied | "Plan status is 'proposed', not 'approved'" | Mocked plan data |
| 12 | Expired/invalid token → authorization denied | "Approval token has expired" / "Invalid approval token" | Mocked token data |
| 13 | Retry/resume with stale approval → authorization denied | `verifyPlanApproval()` re-checks all conditions | Mocked plan + token |
| 14 | Scheduler execution with stale approval → authorization denied | `assertPlanExecutionAllowed()` throws → `failed` run recorded | Mocked workflow + tick |
| 15 | Direct workflow manipulation bypass → rejected | `validateProgramScope()` returns 400 for ineligible assets | Mocked API request |

Tests 8 would currently FAIL (Gap B — restricted assets not in fingerprint). This is a confirmed bug.

## 8. Recommended Remediation (NOT IMPLEMENTED)

1. **Fix `computeProgramScopeFingerprint()`** to include actual `assetGroupId` and `restrictedAssets` (addresses Gaps A and B)
2. **Re-create or update the existing plan** to align `scope.excluded` with program's current excluded list (addresses Gap C)
3. **Add cross-validation** in `assertPlanScopeValid()` that plan's excluded list is a subset of program's excluded list (defense in depth)

## 9. Change Impact Confirmation

| Item | Modified? |
|------|-----------|
| Bumble program records | NO |
| Asset-group inventory | NO |
| Assessment plan records | NO |
| Approvals/fingerprints | NO |
| Source code | NO |
| Production service | NO |
| Handover document | NO |

## 10. Final Readiness Decision

**Phase 5G-2C is complete.** The authorization boundary is enforced across all assessment paths. Three gaps (A, B, C) were identified but do not constitute active bypasses because no approvals currently exist and all execution paths independently call `assertPlanScopeValid()` at verification time.

**STOPPED.** Awaiting operator review of findings before any remediation or Phase 5G-2D.