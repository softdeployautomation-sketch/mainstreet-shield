# Part C3 — Monitoring Tests + Frontend Handoff

## Objective

Create regression tests for the monitoring capability contract and formally hand off the contract to the frontend agent. Since C2 is design-only (no endpoint implementation yet), tests verify:
1. The contract document structure and completeness
2. Auth patterns are consistent with existing codebase conventions
3. Delegation targets (service modules) exist and are importable
4. Error states follow the `{ "error": "<code>" }` convention

Also create a frontend handoff document confirming the monitoring contract is ready for frontend integration planning.

## Files to Create (Part C3)

1. `tests/phase-c3-monitoring-contract.test.ts` — regression tests for monitoring contract
2. `task/PLAN-MSS-PART-C3-FRONTEND-HANDOFF.md` — frontend handoff plan (optional, could be section in STEPS)

## Dependencies (verified in code)

- `task/MSS_MONITORING_CAPABILITY_CONTRACT.md` — C2 contract document (exists)
- `lib/auth.ts` — `getSession`, `requirePasswordUser`, `requireAdmin`
- `lib/admin-infrastructure.ts` — `getServiceState`, `controlService`
- `lib/admin-settings.ts` — `getAdminSettings`
- `lib/assessment/synthetic/kill-switch.ts` — kill switch functions
- `lib/assessment/program.ts` — `isAssetEligible`, `validateProgramScope`
- `prisma/schema.prisma` — `ShieldKillSwitch`, `InfraActionLog`, `ShieldLinuxVM`, `CompanyAsset`, `WorkflowRun`, `AssessmentPlan`, `AgentFinding`, `ReportDocument` models

## Risks

| Risk | Mitigation |
|------|-----------|
| Tests reference contract that hasn't been implemented yet | Tests verify contract structure, not runtime behavior; runtime tests deferred to live QA |
| Delegation target imports fail | Verify each module exports expected functions at test time |
| Auth pattern drift | Test that `getSession` + `requirePasswordUser` are the auth primitives used throughout |

## Acceptance Criteria

- [ ] `tests/phase-c3-monitoring-contract.test.ts` created
- [ ] Tests verify contract document structure (7 endpoints, auth model, error states)
- [ ] Tests verify delegation targets exist and export expected functions
- [ ] Tests verify auth pattern consistency (`getSession` + `requirePasswordUser`)
- [ ] Tests verify error format convention `{ "error": "<code>" }`
- [ ] `npx tsc --noEmit` passes clean — zero errors from new test file
- [ ] `npx tsx --test tests/phase-c3-monitoring-contract.test.ts` — all tests pass
- [ ] `task/STEPS-MSS-BACKEND-FEATURE-INTEGRATION.md` updated with actual results
- [ ] Frontend handoff documented in STEPS file
- [ ] STOP after completion and await operator authorization for Part C4 (or D1)

## Blockers

None anticipated — contract document exists; tests are structural verification only.

## Next Part

Part C4 — (if exists) or Part D1 — Defence capability assessment (awaiting operator authorization).