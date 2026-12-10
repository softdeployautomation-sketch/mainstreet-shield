# Mainstreet Shield — Part A4 Plan: Human Confirmation and Audit

**Phase:** Phase A — MSS Agent Action Layer  
**Part:** A4 — Human confirmation and audit  
**Repo:** `/Users/mikeolab/mainstreet-shield`  
**Target file:** `lib/assessment/agent-actions.ts` (enhance existing Part A3 file)  
**Status:** PLANNED  
**Date:** 2026-09-12

---

## Objective

Formalize the human confirmation and audit layer on top of the existing agent action layer. Ensure every state-modifying or destructive action has:
1. Explicit confirmation requirements documented and enforced
2. Audit trail entries with proper authority attribution (agent vs human)
3. Queryable audit history for compliance review

---

## Files to modify (Part A4)

- `lib/assessment/agent-actions.ts` — Add confirmation requirements, confirmation wrapper, audit trail queries, and destructive-action guards

No new files. No Prisma schema changes. No modifications to existing `lib/assessment/*.ts` Phase 5G files.

---

## Dependencies (verified in code)

- `lib/assessment/memory.ts` — `recordAssessmentMemory`, `recordHumanApprovedLesson`, `getAssessmentMemory`, `getAssessmentMemoryEdges`, `linkAssessmentMemory`
- `lib/assessment/orchestrator.ts` — `assertPlanExecutionAllowed`, `verifyPlanApproval`
- `lib/auth.ts` — `getSession`, `requirePasswordUser`, `requireAdmin`
- `lib/db.ts` — Prisma client (`db.memoryNode`, `db.memoryEdge`)
- `task/MSS_AGENT_ACTION_ARCHITECTURE.md` — Part A2 architecture (confirmation principles)
- `task/PARALLEL_INTEGRATION_CONTRACT.md` — API contract (auth model, error format)

---

## Risks

| Risk | Mitigation |
|------|------------|
| Circular dependencies | Use dynamic imports following existing pattern |
| Modifying protected Phase 5G files | Only editing `agent-actions.ts` (new file from Part A3) |
| Weakening enforcement | Confirmation adds a layer; never removes existing enforcement |
| Over-engineering | Keep confirmation wrapper minimal; delegate to existing `askUser`/`approveDestructiveCommand` |

---

## Acceptance Criteria

- [ ] `lib/assessment/agent-actions.ts` updated with confirmation requirements on all state-modifying/destructive actions
- [ ] Destructive actions (`deleteWorkflow`, `cancelSyntheticExecution`, `revokeOrchestratedApproval`, `invalidatePlanApproval`) require human confirmation via `askUser`/`approveDestructiveCommand`
- [ ] Audit trail query functions added (`getAuditTrail`, `getConfirmationHistory`)
- [ ] All state-modifying actions record audit entries with proper authority attribution
- [ ] Confirmation state tracking (pending/confirmed/rejected) for auditability
- [ ] `npx tsc --noEmit` passes clean — zero errors
- [ ] No Prisma schema changes
- [ ] STOP after completion and await operator authorization for Part A5

---

## Detailed Design

### 1. Confirmation Requirement Metadata

Each action gets a `confirmationRequirement` field:
- `"none"` — read-only or agent-safe action
- `"human"` — requires explicit human confirmation (`askUser`/`approveDestructiveCommand`)
- `"admin"` — requires admin session (already enforced via `requireAdminSession`)

### 2. Confirmation Wrapper

Add `requireConfirmation(input)` helper that:
- Calls `askUser` with sessionId and prompt
- Returns confirmation result (approved/rejected)
- Throws `AgentActionError` if rejected or not confirmed

### 3. Audit Trail Queries

Add:
- `getAuditTrail(companyId, options)` — query memory nodes by action type/authority
- `getConfirmationHistory(companyId)` — query human-confirmed actions

### 4. Destructive Action Guards

Update:
- `deleteWorkflow` — require confirmation before deletion
- `cancelSyntheticExecution` — already has kill-switch auth + human record; add confirmation
- `revokeOrchestratedApproval` — add confirmation before revocation
- `invalidatePlanApproval` — add confirmation before invalidation

### 5. Authority Attribution

Ensure all `recordAgentAction` calls use `"agent"` authority and all `recordHumanAction` calls use `"admin"`/`"human"` authority, matching `memory.ts` `humanReviewed` flag.

---

## Actual Results (to be filled in after implementation)

---

## Blockers (to be filled in after implementation)

---

## Next Part

Part A5 — Agent regression testing + frontend contract