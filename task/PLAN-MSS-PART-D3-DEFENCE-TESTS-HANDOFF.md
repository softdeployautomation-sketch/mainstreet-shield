# Part D3 — Defence Tests + Frontend Handoff Plan

## Objective
Create `tests/phase-d3-defence-contract.test.ts` — regression tests for the defence capability contract (Part D2). Also formally hand off the defence contract to the frontend agent. Since D2 was design-only (no endpoint implementation), tests verify contract structure, auth primitives, delegation targets, Prisma models, and error state conventions — same pattern as C3.

## Files to create (Part D3)
1. `tests/phase-d3-defence-contract.test.ts` — regression tests (defence contract)

## Dependencies (verified in D2 contract + D1 assessment)
- `lib/auth.ts` — `getSession`, `requirePasswordUser`, `requireAdmin`
- `lib/assessment/synthetic/kill-switch.ts` — `getKillSwitchState()`
- `lib/assessment/program.ts` — `isAssetEligible`, `validateProgramScope`
- `lib/rate-limit.ts` — `createRateLimiter()` (for protection-status rate-limit data)
- `prisma/schema.prisma` — `AgentFinding`, `MemoryNode`, `MemoryEdge`, `ShieldKillSwitch`, `InfraActionLog`, `Notification` models
- `task/MSS_DEFENCE_CAPABILITY_CONTRACT.md` — Part D2 output (7 endpoints)

## Risks
| Risk | Mitigation |
|------|-----------|
| Defence endpoints not yet implemented | Tests verify contract structure only (no live server needed), same as C3 |
| Missing Prisma models for defence entities | Tests verify existing models only (AgentFinding, MemoryNode, etc.); gaps documented in contract |
| Modifying protected Phase 5G files | Test file is new under `tests/`; no `lib/assessment/*.ts` changes |

## Acceptance Criteria
- [x] `tests/phase-d3-defence-contract.test.ts` created
- [x] Tests verify auth primitives exported (`getSession`, `requirePasswordUser`, `requireAdmin`)
- [x] Tests verify kill-switch delegation target exported (`getKillSwitchState`)
- [x] Tests verify program scope delegation targets exported (`isAssetEligible`, `validateProgramScope`)
- [x] Tests verify rate-limit delegation target exported (`createRateLimiter`)
- [x] Tests verify Prisma models exist: AgentFinding, MemoryNode, MemoryEdge, ShieldKillSwitch, InfraActionLog, Notification
- [x] Tests verify D2 contract document defines all 7 defence endpoints
- [x] Tests verify D2 contract defines auth model
- [x] Tests verify D2 contract defines error states
- [x] `npx tsc --noEmit` passes clean — zero errors from new test file
- [x] `npx tsx --test tests/phase-d3-defence-contract.test.ts` — all tests pass (or skip server-only modules as expected)
- [x] STOP after completion and await operator authorization for Part E1

## Frontend Handoff — Defence Contract
| Item | Specification |
|------|--------------|
| Endpoints | 7 GET-only routes under `/api/mss/defence/*` |
| Auth | `getSession()` + `requirePasswordUser(session)` → 401/403; `requireAdmin()` for infra-log |
| Company scoping | Non-admin: user's company only; Admin: override for infra-log |
| Error format | `{ "error": "<code>" }` — consistent with existing routes |
| Response shape | `{ "ok": true, "data": {...} }` — consistent wrapper |
| No Prisma changes | Uses existing models only |
| No Phase 5G modifications | Contract is new, doesn't touch existing files |
