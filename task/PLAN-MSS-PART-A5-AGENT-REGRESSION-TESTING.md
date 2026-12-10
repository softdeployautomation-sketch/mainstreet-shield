# Mainstreet Shield — Part A5 Plan: Agent Regression Testing + Frontend Contract

**Phase:** Phase A — MSS Agent Action Layer  
**Part:** A5 — Agent regression testing + frontend contract  
**Repo:** `/Users/mikeolab/mainstreet-shield`  
**Target files:** `tests/phase-a5-agent-actions-regression.test.ts` (CREATE)  
**Status:** PLANNED  
**Date:** 2026-09-12

---

## Objective

1. Write regression tests for `lib/assessment/agent-actions.ts` — verifying all exported agent action functions, enforcement boundaries, and error handling.
2. Verify frontend contract alignment against `PARALLEL_INTEGRATION_CONTRACT.md` and `FRONTEND_BACKEND_HANDOFF.md`.
3. Update `STEPS-MSS-BACKEND-FEATURE-INTEGRATION.md` with actual results.

**Testing approach:** Follow existing patterns from `phase5g31-synthetic-infrastructure.test.ts` — isolated tests. No database writes where possible. No external targets.

---

## What to Test (9 categories from agent-actions.ts)

**Session & Permission Helpers** — `requireAuthenticatedSession` (401), `requireCompanyUser` (403), `requireCompanyScope` (403 cross-company), `requireAdminSession` (403)

**Audit Helpers** — `recordAgentAction`, `recordHumanAction`, `getAuditTrail`, `getConfirmationHistory`

**Confirmation** — `requireConfirmation` (calls ask-user, throws on rejection)

**5.1 Assessment Plans** — `createAssessmentPlan`, `requestPlanApproval`, `getNextAction`, `recalculateNextAction`, `updatePlanStatus`

**5.2 Scope & Eligibility** — `validateAssetsForAssessment`, `checkAssetEligibility`, `getProgramScope`, `listPrograms`

**5.3 Orchestration** — `createOrchestratedPlan`, `executeOrchestratedPlan`, `markOrchestratedPlanExecuted`, `revokeOrchestratedApproval`

**5.4 Synthetic Execution** — `startSyntheticExecution`, `executeSyntheticStage`, `cancelSyntheticExecution`, `finalizeSyntheticExecution`, `getSyntheticExecutionResult`, `getSyntheticAuthorization`

**5.5 Evidence & Reports** — `getSyntheticEvidence`, `generateSyntheticReport`, `listReportDocuments`

**5.6 Memory** — `recordAssetObservation`, `recordAssessmentHypothesis`, `recordHumanApprovedLesson`, `linkAssessmentMemory`, `getAssessmentMemory`

**5.7 Workflow** — `createWorkflow`, `updateWorkflow`, `deleteWorkflow`, `runWorkflow`, `skipRun`

**5.8 Admin** — `freezeKillSwitch`, `clearKillSwitch`, `getKillSwitchState`, `invalidatePlanApproval`, `getPendingApprovals`

**5.9 Confirmation** — `askUser`, `approveDestructiveCommand`

---

## Frontend Contract Verification

- All exported functions have matching input/output types
- Error format matches `{ "error": "<code>" }` convention
- Auth pattern matches `getSession()` + `requirePasswordUser(session)`
- Company-scoping enforced on all data-returning functions
- Role gating preserved (admin vs user)
- Synthetic results labelled `syntheticLabel: true` where applicable

---

## Dependencies

`lib/assessment/agent-actions.ts`, `lib/auth.ts`, `lib/db.ts`, `lib/assessment/memory.ts`, `lib/assessment/synthetic/*`, `lib/assessment/program.ts`, `lib/assessment/approval.ts`, `lib/assessment/orchestrator.ts`, `lib/assessment/planner.ts`, `lib/assessment/playbooks.ts`

---

## Risks

| Risk | Mitigation |
|------|------------|
| Circular dependencies | Tests import module directly |
| Database writes | Mock Prisma where possible; follow existing test isolation patterns |
| External API calls (ask-user, agent) | Mock fetch or skip network-dependent tests |

---

## Acceptance Criteria

- [ ] `tests/phase-a5-agent-actions-regression.test.ts` created
- [ ] Tests cover all 9 action categories (5.1–5.9)
- [ ] Session/permission helpers tested (401, 403, scope enforcement)
- [ ] Confirmation requirement tested for destructive actions
- [ ] Frontend contract alignment verified (types, errors, auth, scoping)
- [ ] `npx tsc --noEmit` passes clean — zero errors from new test file
- [ ] `npx tsx --test tests/phase-a5-agent-actions-regression.test.ts` runs without errors
- [ ] `task/STEPS-MSS-BACKEND-FEATURE-INTEGRATION.md` updated with actual results
- [ ] STOP after completion and await operator authorization for next part

---

## Actual Results (to be filled in after implementation)

---

## Blockers (to be filled in after implementation)

---

## Next Part

Part A6 — Regression test verification + final frontend contract confirmation, or proceed to Phase B continuation.