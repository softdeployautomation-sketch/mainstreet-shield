# Plan: Part A3 — MSS Agent Action Implementation

**Repo:** `/Users/mikeolab/mainstreet-shield`
**Phase:** Phase A — MSS Agent Action Layer
**Part:** A3 — Agent action implementation (`lib/assessment/agent-actions.ts`)
**Status:** PLANNED
**Date:** 2026-09-12

---

## Objective

Implement `lib/assessment/agent-actions.ts` — a new thin orchestration layer that coordinates between the MSS Agent (frontend chat interface) and existing backend services. The implementation must follow the architecture defined in `task/MSS_AGENT_ACTION_ARCHITECTURE.md` (Part A2 output).

**agent-actions.ts is a NEW file.** It does not modify any existing `lib/assessment/*.ts` files. All business logic is delegated to existing services.

---

## Files to Create

| File | Purpose |
|------|---------|
| `lib/assessment/agent-actions.ts` | Agent action layer — typed action entry points delegating to existing services |

**No existing files will be modified.**

---

## Dependencies (verified in code)

- `lib/assessment/program.ts` — getProgram, getProgramScope, isAssetEligible, validateProgramScope, computeProgramScopeFingerprint
- `lib/assessment/approval.ts` — requestPlanApproval, verifyPlanApproval, assertPlanExecutionAllowed, invalidatePlanApproval, getPendingApprovals
- `lib/assessment/orchestrator.ts` — createOrchestratedPlan, executeOrchestratedPlan, markOrchestratedPlanExecuted, revokeOrchestratedApproval, calculateNextAction, recalculateNextAction
- `lib/assessment/planner.ts` — createAssessmentPlan, getAssessmentPlan, listAssessmentPlans, saveAssessmentPlan, updatePlanStatus, markPlanExecuted
- `lib/assessment/memory.ts` — recordAssessmentMemory, linkAssessmentMemory, getAssessmentMemory, recordHumanApprovedLesson, recordAssessmentHypothesis, recordAssetObservation
- `lib/assessment/playbooks.ts` — listPlaybooks, getPlaybook
- `lib/assessment/synthetic/execution.ts` — executeSyntheticPlaybook, executeSyntheticStage, cancelSyntheticExecution, finalizeSyntheticExecution, getSyntheticExecutionResult, getSyntheticAuthorization
- `lib/assessment/synthetic/kill-switch.ts` — freezeKillSwitch, clearKillSwitch, isAuthorizedForKillSwitch, getKillSwitchState
- `lib/assessment/synthetic/evidence.ts` — recordSyntheticEvidence, getSyntheticEvidence, getSyntheticEvidenceByExecution
- `lib/assessment/synthetic/report.ts` — generateSyntheticReport
- `lib/auth.ts` — getSession, requirePasswordUser, requireAdmin
- `@/lib/db` — db
- `task/MSS_AGENT_ACTION_ARCHITECTURE.md` — Part A2 architecture reference

---

## Risks

| Risk | Mitigation |
|------|------------|
| Circular imports between agent-actions.ts and existing services | Use dynamic `import()` for cross-module references (pattern already established in planner.ts/approval.ts) |
| Accidental weakening of enforcement | agent-actions.ts delegates all scope/approval/kill-switch checks to existing services; never bypasses enforcement boundaries |
| Prisma schema changes needed | Architecture uses existing models only; flag as blocker if new model required |
| TypeScript type mismatches with existing service signatures | Cross-reference every import against actual service function signatures before implementation |
| agent-actions.ts conflicts with protected Phase 5G files | It is a NEW file; no existing `lib/assessment/*.ts` files are modified |

---

## Acceptance Criteria

- [ ] `lib/assessment/agent-actions.ts` exists and compiles
- [ ] All 30+ action signatures from architecture implemented as exported functions
- [ ] Each action delegates to the correct existing service function
- [ ] Session + password user enforcement on all user-facing actions
- [ ] Admin-only enforcement on admin actions (kill switch, invalidate approval, etc.)
- [ ] Company-scoped data access on all actions
- [ ] Kill-switch checked on all synthetic execution actions
- [ ] Approval enforcement (assertPlanExecutionAllowed) on executeOrchestratedPlan
- [ ] Human confirmation required for destructive/approval-gated actions
- [ ] Audit trail via recordAssessmentMemory (agent) / recordHumanApprovedLesson (human)
- [ ] Standardized error handling (throw AgentActionError with code, message, statusCode)
- [ ] `npx tsc --noEmit` passes clean (no new type errors)
- [ ] STOP after completion and await operator authorization for Part A4

---

## Actual Results (to be filled in after execution)

_Pending — will update after implementing agent-actions.ts and running tsc._

---

## Blockers

None anticipated.

---

## Next Part

Part A4 — Human confirmation and audit (after operator authorization).
