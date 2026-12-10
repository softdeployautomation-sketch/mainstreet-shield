# Plan: Part A2 — MSS Agent Action Architecture

**Repo:** `/Users/mikeolab/mainstreet-shield`
**Phase:** Phase A — MSS Agent Action Layer
**Part:** A2 — Agent action architecture design
**Status:** PLANNED
**Date:** 2026-09-12

---

## Objective

Create `task/MSS_AGENT_ACTION_ARCHITECTURE.md` — the architecture design document for the MSS Agent Action Layer (`lib/assessment/agent-actions.ts`, which does NOT yet exist).

The architecture document will define how the agent action layer coordinates between the MSS Agent (frontend chat interface) and the existing backend services (orchestrator, planner, program, approval, memory, synthetic, kill-switch), preserving all existing enforcement boundaries (scope, approval, auth, kill-switch, role gating).

---

## Files to Create

| File | Purpose |
|------|---------|
| `task/MSS_AGENT_ACTION_ARCHITECTURE.md` | Architecture design for `lib/assessment/agent-actions.ts` — action signatures, confirmation/audit flow, error handling, integration points, frontend contract implications |

**No existing files will be modified.** This is a net-new markdown design document under `task/`. No `lib/`, `app/api/`, or `prisma/` changes in this part.

---

## Dependencies (verified in code)

- `lib/assessment/program.ts` — program scope, fingerprint, eligibility (getProgram, getProgramScope, isAssetEligible, validateProgramScope, computeProgramScopeFingerprint)
- `lib/assessment/approval.ts` — approval verification/tokens (requestPlanApproval, verifyPlanApproval, assertPlanExecutionAllowed, invalidatePlanApproval, getPendingApprovals)
- `lib/assessment/orchestrator.ts` — assessment orchestration (createOrchestratedPlan, executeOrchestratedPlan, markOrchestratedPlanExecuted, revokeOrchestratedApproval, calculateNextAction, recalculateNextAction, recordOrchestrationHypothesis/Observation/Lesson, linkOrchestrationMemory, getOrchestrationMemory)
- `lib/assessment/planner.ts` — assessment planning (createAssessmentPlan, getAssessmentPlan, listAssessmentPlans, saveAssessmentPlan, updatePlanStatus, markPlanExecuted)
- `lib/assessment/memory.ts` — assessment memory (recordAssessmentMemory, linkAssessmentMemory, getAssessmentMemory, recordHumanApprovedLesson, recordAssessmentHypothesis, recordAssetObservation)
- `lib/assessment/playbooks.ts` — playbook management (listPlaybooks, getPlaybook, matchPlaybookToAssetTypes)
- `lib/assessment/synthetic/*` — synthetic execution, evidence, report, kill-switch (executeSyntheticPlaybook, executeSyntheticStage, cancelSyntheticExecution, finalizeSyntheticExecution, getSyntheticExecutionResult, recordSyntheticEvidence, generateSyntheticReport, setKillSwitch, clearKillSwitch, isAuthorizedForKillSwitch, getKillSwitchState)
- `lib/mss-agent.ts` — MSS Agent VM session management (GET/POST /api/mss/agent, chat, context, events, sessions, workflow, ask-user, complete)
- `lib/auth.ts` — getSession, createSession, requireAdmin, requirePasswordUser
- `prisma/schema.prisma` — models: User, Program, CompanyAsset, CompanyAssetGroup, Workflow, WorkflowRun, AgentFinding, ReportDocument, MemoryNode, ApprovalToken, ProgramAssessment, ShieldKillSwitch, Notification, etc.
- `app/api/mss/*` — all route handlers under `/api/mss/`
- `task/MSS_AGENT_ACTION_CAPABILITY_INVENTORY.md` — Part A1 output (defines existing actions this layer builds on)
- `task/PARALLEL_INTEGRATION_CONTRACT.md` — existing API contract reference

---

## Risks

| Risk | Mitigation |
|------|------------|
| Circular dependencies between agent-actions.ts and existing services | Use dynamic imports where needed (as planner.ts already does for program.ts); keep agent-actions.ts as a thin orchestration layer, not re-implementing service logic |
| Modifying protected Phase 5G files | agent-actions.ts is a NEW file; no changes to existing `lib/assessment/*.ts` files |
| Weakening scope/approval/kill-switch enforcement | agent-actions.ts delegates all enforcement to existing services; never bypasses assertPlanExecutionAllowed, verifyPlanApproval, or kill-switch checks |
| Inventing operations not supported by existing services | Every agent action maps 1:1 to an existing service function; no new business logic invented |
| No Prisma schema changes needed | Architecture uses existing models only; any new model requirement is flagged as a blocker |

---

## Acceptance Criteria

- [ ] `task/MSS_AGENT_ACTION_ARCHITECTURE.md` exists
- [ ] Architecture covers all 9 capability categories from Part A1 inventory
- [ ] Each action has: name, input type, output type, existing service delegation, required permissions/tier, confirmation requirement, error states
- [ ] Confirmation/audit flow documented (human confirmation for destructive actions, audit trail via memory nodes)
- [ ] All protected boundaries preserved (scope enforcement, approval enforcement, kill-switch, auth, role gating)
- [ ] No Prisma schema changes required (or flagged as blocker if needed)
- [ ] `npx tsc --noEmit` passes clean (no new type errors — markdown only)
- [ ] STOP after completion and await operator authorization for Part A3 (implementation)

---

## Actual Results (to be filled in after execution)

_Pending — will update after creating the architecture document and running tsc._

---

## Blockers

None anticipated.

---

## Next Part

Part A3 — Agent action implementation (`lib/assessment/agent-actions.ts`) (after operator authorization).
