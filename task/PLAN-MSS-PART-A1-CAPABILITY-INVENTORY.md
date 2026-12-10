# Plan: Part A1 — MSS Agent Action Capability Inventory

**Repo:** `/Users/mikeolab/mainstreet-shield`  
**Phase:** Phase A — MSS Agent Action Layer  
**Part:** A1 — Create `task/STEPS-MSS-BACKEND-FEATURE-INTEGRATION.md` and `task/MSS_AGENT_ACTION_CAPABILITY_INVENTORY.md`  
**Status:** PLANNED  
**Date:** 2026-09-12  

---

## Objective

Create two coordination task files under `task/` for Phase A Part A1:

1. `task/STEPS-MSS-BACKEND-FEATURE-INTEGRATION.md` — step tracking file for Part A1 (and the broader Phase A integration work). Records objective, files, dependencies, risks, acceptance criteria, actual results, blockers, and next part.
2. `task/MSS_AGENT_ACTION_CAPABILITY_INVENTORY.md` — capability inventory documenting every existing backend action/route/service across dashboard summaries, assets/asset groups, assessment planning, findings/review, evidence retrieval, workflow management, reports/export, integration status, and administration functions. For each action: name, description, existing service/route, required permissions/tier, request/response structure, confirmation requirements, error states.

**Constraint:** Do not invent missing operations. Document only what exists in code.

---

## Files to Create

| File | Purpose |
|------|---------|
| `task/STEPS-MSS-BACKEND-FEATURE-INTEGRATION.md` | Step tracking for Part A1 + Phase A integration |
| `task/MSS_AGENT_ACTION_CAPABILITY_INVENTORY.md` | Capability inventory of all existing backend actions |

**No existing files will be modified.** These are net-new files under `task/`.

---

## Dependencies (verified in code)

- `lib/assessment/program.ts` — program scope, fingerprint, eligibility (createProgram, getProgram, listPrograms, isAssetEligible, validateProgramScope, computeProgramScopeFingerprint, etc.)
- `lib/assessment/approval.ts` — approval verification/tokens (requestPlanApproval, verifyPlanApproval, assertPlanExecutionAllowed, etc.)
- `lib/assessment/orchestrator.ts` — assessment orchestration (createOrchestratedPlan, executeOrchestratedPlan, etc.)
- `lib/assessment/planner.ts` — assessment planning (createAssessmentPlan, getAssessmentPlan, etc.)
- `lib/assessment/memory.ts` — assessment memory
- `lib/assessment/playbooks.ts` — playbook management
- `lib/assessment/synthetic/*` — synthetic execution, evidence, report, kill-switch
- `lib/mss-agent.ts` — MSS Agent VM session management (GET/POST /api/mss/agent)
- `lib/auth.ts` — getSession, createSession, requireAdmin
- `prisma/schema.prisma` — models: User, Program, CompanyAsset, CompanyAssetGroup, Workflow, WorkflowRun, AgentFinding, ReportDocument, MemoryNode, ApprovalToken, ProgramAssessment, etc.
- `app/api/mss/*` — all route handlers under `/api/mss/`
- `task/PARALLEL_INTEGRATION_CONTRACT.md` — existing API contract reference
- `task/PARALLEL_BACKEND_STATUS.md` — existing backend status reference

---

## Risks

| Risk | Mitigation |
|------|------------|
| Inventing operations that don't exist | Cross-reference every entry against actual code; mark uncertain items as "unavailable" |
| Missing an existing route/service | Use the full `find app/api/mss` + `grep ^export lib/assessment` inventory already gathered |
| Inaccurate permissions/tier info | Use the documented auth model from `PARALLEL_INTEGRATION_CONTRACT.md` (getSession + requirePasswordUser; roles user/admin) |
| Modifying protected Phase 5G files | Only creating new `task/*.md` files; no `lib/`, `app/api/`, or `prisma/` changes |

---

## Acceptance Criteria

- [ ] `task/STEPS-MSS-BACKEND-FEATURE-INTEGRATION.md` exists with Part A1 objective, files, dependencies, risks, acceptance criteria, actual results section (initially pending), blockers, next part
- [ ] `task/MSS_AGENT_ACTION_CAPABILITY_INVENTORY.md` exists covering all 9 categories (dashboard, assets/asset groups, assessment planning, findings/review, evidence, workflow, reports/export, integration, administration)
- [ ] Each inventory entry has: name, description, existing service/route, required permissions/tier, request/response structure, confirmation requirements, error states
- [ ] No invented operations — every entry traceable to actual code
- [ ] `npx tsc --noEmit` passes clean (no new type errors introduced — these are markdown files, so tsc should be unaffected)
- [ ] STOP after completion and await operator authorization for Part A2

---

## Actual Results (to be filled in after execution)

_Pending — will update after creating files and running tsc._

---

## Blockers

None anticipated.

---

## Next Part

Part A2 — Agent action architecture (after operator authorization).
