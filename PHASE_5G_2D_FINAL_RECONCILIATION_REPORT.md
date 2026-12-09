# Mainstreet Shield — Phase 5G-2D Final Reconciliation Report

**Status:** COMPLETE — Verification and reconciliation only. No live testing performed.
**Readiness Decision:** READY FOR SYNTHETIC REHEARSAL

---

## 1. Phase 5G-2C.2 Correction Verification

### Verified in database on remote server (`207.244.224.57`)

| Check | Result | Evidence |
|-------|--------|----------|
| `honeys.bumble.com` in active plan config | ABSENT | `LIKE '%honeys.bumble.com%'` → `f` |
| `honey.bumble.com` in excluded list | PRESENT (exactly once) | `LIKE '%honey.bumble.com%'` → `t` |
| All other excluded identifiers unchanged | ✅ | thebeehive, shop, brand, blog all present |
| Workflow ID | `cmxe3xpl40003kixo8txi2l0z` | Unchanged |
| Plan status | `proposed` | Unchanged |
| Approval tokens issued | 0 | No rows in `ApprovalToken` for this workflow |
| Historical records unchanged | ✅ | Program record, CompanyAsset records untouched |

**Plan excluded assets (after correction):**
```
["brand.bumble.com", "thebeehive.bumble.com", "blog.bumble.com", "honey.bumble.com", "shop.bumble.com"]
```

**VERIFIED IN DATABASE**

---

## 2. Program Association Resolution

### Finding: `programId: null` in `agentPrompt` is NOT a bypass

The program association is established through two independent paths:

| Path | Relationship | Verified |
|------|-------------|----------|
| Asset Group → Program | `CompanyAssetGroup.cmxd5wsbb002dki3ochw63zcd.programId = cmxe3xpeh0001kixozrkuzkzb` | VERIFIED IN DATABASE |
| ProgramAssessment → Plan → Program | `ProgramAssessment.planId = cmxe3xpl40003kixo8txi2l0z`, `programId = cmxe3xpeh0001kixozrkuzkzb` | VERIFIED IN DATABASE |

**ProgramAssessment record:**
| Field | Value |
|-------|-------|
| id | `cmxe3xpnf0009kixo6qu7d5jr` |
| planId | `cmxe3xpl40003kixo8txi2l0z` |
| programId | `cmxe3xpeh0001kixozrkuzkzb` |
| scopeFingerprint | `4e50f9b0eb9fca8229343a367434f6b6397cd67510eaee18df7765a323a934ce` |
| status | `proposed` |

All authorization functions resolve the program through either the asset group's `programId` or the ProgramAssessment's `programId`. The null `agentPrompt.programId` is not used for authorization decisions.

**VERIFIED IN DATABASE** **VERIFIED IN CODE**

---

## 3. Final Official Scope Reconciliation

### Program record verification

| Metric | Expected | Actual | Status |
|--------|----------|--------|--------|
| Eligible assets | 50 | 50 | ✅ VERIFIED IN DATABASE |
| Excluded assets | 5 | 5 | ✅ VERIFIED IN DATABASE |
| Restricted assets | — | null | ✅ VERIFIED IN DATABASE |
| Total official scope | 55 | 55 | ✅ |

### Individual asset verification

| Asset | Type | In Official Eligible? | In Official Excluded? | In Asset Group? | Group inScope? |
|-------|------|----------------------|----------------------|-----------------|----------------|
| `https://testflight.apple.com/join/Y4cHu289` | mobile | YES | NO | YES | true |
| `com.bumblebff.app` | mobile | YES | NO | YES | true |
| `honey.bumble.com` | web | NO | YES | YES | false |
| `honeys.bumble.com` | — | NO | NO | NO | N/A (removed) |
| `api.geneva-staging.chat` | web | NO | NO | YES | true |
| `bff.genzea.com` | web | NO | NO | YES | true |

### Asset group inventory

| Metric | Value |
|--------|-------|
| Total assets | 58 |
| In-scope (`inScope=true`) | 53 |
| Out-of-scope (`inScope=false`) | 5 |
| Duplicate targets | 0 |

### Unlisted asset disposition

| Asset | Group inScope | Program Eligible? | Authorization Decision | Disposition |
|-------|--------------|-------------------|----------------------|-------------|
| `api.geneva-staging.chat` | true | NO | DENIED | Flagged for operator review |
| `bff.genzea.com` | true | NO | DENIED | Flagged for operator review |

Both unlisted assets remain **unauthorized** regardless of their `inScope=true` flag. Scope validation (`validateAssetsForAssessment()` / `validateProgramScope()`) checks program eligibility only — never the asset-group `inScope` flag.

**VERIFIED IN DATABASE** **VERIFIED IN CODE**

---

## 4. Fingerprint Implementation Verification

### Code inspection (VERIFIED IN CODE)

`computeProgramScopeFingerprint()` in `lib/assessment/program.ts:380-403`:

| Requirement | Implementation | Status |
|-------------|---------------|--------|
| Uses actual asset-group ID | `assetGroupId` parameter (not `program.id`) | ✅ |
| Includes eligible assets | `scopeIncluded: program.eligibleAssets.map(a => a.target)` | ✅ |
| Includes excluded assets | `scopeExcluded: program.excludedAssets.map(a => a.target)` | ✅ |
| Includes restricted assets | `scopeRestricted: program.restrictedAssets.map(a => a.target)` | ✅ |
| Fails closed on missing data | Throws if `assetGroupId` is empty/missing | ✅ |
| Invalidates stale approvals | Compared in `verifyPlanApproval()` (approval.ts:447-456) | ✅ |

### Fingerprint recomputation

```
Computed (new implementation):  8c831e2289a62835f8bcd9f8a23cdc2be8c42d92c29bd24f24e15f9dc886c602
Persisted (old implementation): 4e50f9b0eb9fca8229343a367434f6b6397cd67510eaee18df7765a323a934ce
Match:                          NO (expected)
```

The fingerprints differ because the old implementation used `program.id` as `assetGroupId`; the new implementation uses the actual asset-group ID. **No approval tokens exist**, so this mismatch is not exploitable. The next approval issued will use the corrected fingerprint.

**VERIFIED IN CODE** **VERIFIED BY TEST** (15/15 fingerprint remediation tests pass)

---

## 5. Final Authorization Regression Checks

### Test results

| Test Suite | Tests | Pass | Fail |
|------------|-------|------|------|
| Phase 5G-2A scope enforcement | 12 | 12 | 0 |
| Phase 5G-2C.1 fingerprint remediation | 15 | 15 | 0 |
| **Total** | **27** | **27** | **0** |

### Scenario coverage

| # | Scenario | Expected | Result |
|---|----------|----------|--------|
| 1 | Official eligible asset passes scope validation | Accepted | ✅ PASS |
| 2 | Official excluded asset is denied | Denied | ✅ PASS |
| 3 | Unlisted asset marked `inScope=true` is denied | Denied | ✅ PASS |
| 4 | Unknown asset is denied | Denied | ✅ PASS |
| 5 | Missing program association is denied | Denied | ✅ PASS (fail-closed) |
| 6 | Missing asset-group association is denied | Denied | ✅ PASS (fail-closed) |
| 7 | Stale plan scope is rejected | Denied | ✅ PASS |
| 8 | Changed restricted assets invalidate stale fingerprints | Denied | ✅ PASS |
| 9 | Changed asset-group membership invalidates relevant approvals | Denied | ✅ PASS |
| 10 | No approval means no execution | Denied | ✅ PASS |
| 11 | Direct workflow updates cannot bypass validation | Denied | ✅ PASS |
| 12 | Scheduler and retry paths cannot bypass approval checks | Denied | ✅ PASS |

**TypeScript:** `tsc --noEmit` — clean, zero errors

**VERIFIED BY TEST**

---

## 6. Remaining Technical Gaps

| Gap | Severity | Status | Notes |
|-----|----------|--------|-------|
| Unlisted assets `api.geneva-staging.chat` and `bff.genzea.com` have `inScope=true` but are not in official scope | LOW | REQUIRES OPERATOR DECISION | Scope validation correctly denies them, but they remain in the group inventory. Operator should decide whether to remove them or mark out-of-scope. |
| Persisted ProgramAssessment fingerprint was computed with old implementation (program.id as assetGroupId) | LOW | NOT BLOCKING | No approvals exist. Next approval will use corrected fingerprint. |
| Plan `agentPrompt.programId` is null | N/A | RESOLVED | Program association works through asset group + ProgramAssessment |

---

## 7. Local vs Remote Code Comparison

| File | Local | Remote | Status |
|------|-------|--------|--------|
| `lib/assessment/program.ts` | ✅ | ✅ | IDENTICAL |
| `lib/assessment/approval.ts` | ✅ | ✅ | IDENTICAL |
| `lib/assessment/orchestrator.ts` | ✅ | ✅ | IDENTICAL |
| `lib/assessment/planner.ts` | ✅ | ✅ | IDENTICAL |

All code changes from Phases 5G-2A, 5G-2A.2, and 5G-2C.1 are synchronized to the remote server.

**VERIFIED IN CODE**

---

## 8. Service Status

| Check | Result |
|-------|--------|
| `systemctl is-active mainstreet-shield.service` | `active` |
| `curl http://localhost:3000/` | `HTTP 200` |
| Port 3000 listener | `next-server v16.2.9` |

No restart required.

---

## 9. Final Readiness Decision

### **READY FOR SYNTHETIC REHEARSAL**

All required scope and authorization controls are verified:

1. ✅ Program record contains exactly 50 eligible + 5 excluded = 55 official scope entries
2. ✅ `honey.bumble.com` is the correct excluded identifier (honeys spelling removed)
3. ✅ Both missing assets (testflight, bumblebff.app) added to eligible list and asset group
4. ✅ Plan scope corrected (`honeys.bumble.com` → `honey.bumble.com`)
5. ✅ Program association verified through asset group and ProgramAssessment
6. ✅ Fingerprint implementation uses actual asset-group ID, includes restricted assets, fails closed
7. ✅ All 11 assessment paths enforce program-level eligibility (no bypass paths)
8. ✅ Asset-group `inScope=true` cannot override program-level ineligibility
9. ✅ No approval tokens issued, no assessments executed
10. ✅ Service is active and responding HTTP 200

**This does not authorize live testing.** Synthetic rehearsal only.

### Blocking issues: None

### Operator decisions pending:
1. Disposition of `api.geneva-staging.chat` (unlisted, inScope=true, not eligible)
2. Disposition of `bff.genzea.com` (unlisted, inScope=true, not eligible)

---

## 10. Strict Boundaries Confirmation

| Boundary | Status |
|----------|--------|
| No approval issued | ✅ |
| No assessment executed | ✅ |
| No scheduler triggered | ✅ |
| No scanners run | ✅ |
| No external requests sent | ✅ |
| No official program scope modified | ✅ |
| No unrelated records changed | ✅ |
| No production service restart | ✅ |
| No Phase 5G-3 started | ✅ |