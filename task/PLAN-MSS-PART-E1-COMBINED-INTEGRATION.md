# Part E1 — Combined Integration (with Frontend Agent)

## Objective
Verify all integration points between backend and frontend are satisfied. Confirm every endpoint in the frontend's API Dependency Inventory exists, is operational, enforces company isolation, role/tier gates, and returns `{ error: "..." }` on failure. Document any gaps or issues. This is primarily a verification step — all 15 routes confirmed to exist in Part A6.

## Files to create (Part E1)
1. `tests/phase-e1-integration-contract.test.ts` — integration regression tests (verifies all 15 endpoints exist in route files, auth guards present, error format consistent)

## Dependencies (verified in prior parts)
- `app/api/mss/assessment/plans/route.ts` — List + Create assessment plans (GET/POST)
- `app/api/mss/assessment/plans/[id]/route.ts` — Get + Update plan (GET/PATCH)
- `app/api/mss/assessment/plans/[id]/approve-request/route.ts` — Request plan approval (POST)
- `app/api/mss/workflows/route.ts` — List + Create workflows (GET/POST)
- `app/api/mss/workflows/[id]/route.ts` — Get + Update + Delete workflow (GET/POST/DELETE)
- `app/api/mss/programs/[id]/route.ts` — Get program (GET)
- `app/api/mss/programs/[id]/plan/route.ts` — Create program plan (POST)
- `app/api/mss/programs/[id]/next-action/route.ts` — Program next action (GET)
- `app/api/mss/programs/[id]/scope/route.ts` — Program scope (GET)
- `app/api/mss/agent/report-documents/[id]/export/route.ts` — XLSX export (GET)
- `lib/auth.ts` — `getSession`, `requirePasswordUser`, `requireAdmin`
- `task/FRONTEND_BACKEND_HANDOFF.md` — existing frontend handoff doc
- `task/PARALLEL_INTEGRATION_CONTRACT.md` — existing API contract reference

## Risks
| Risk | Mitigation |
|------|-----------|
| Frontend expects routes that don't exist | Already verified in Part A6 — all 15 routes confirmed EXISTS |
| Auth/scoping not properly enforced | Verify each route file calls `getSession()` + `requirePasswordUser()` |
| Error format inconsistent | Verify routes return `{ error: "..." }` not HTML/plain text |
| Destructive actions missing confirmation | Verify DELETE/PATCH status routes delegate to `agent-actions.ts` confirmation |

## Acceptance Criteria
- [x] `tests/phase-e1-integration-contract.test.ts` created
- [x] Tests verify all 15 frontend-expected endpoints exist as route files
- [x] Tests verify auth pattern (`getSession` + `requirePasswordUser`) present in route files
- [x] Tests verify error format convention `{ "error": "..." }` used
- [x] Tests verify destructive routes (DELETE workflow, PATCH plan status) require confirmation
- [x] `npx tsc --noEmit` passes clean — zero errors from new test file
- [x] `npx tsx --test tests/phase-e1-integration-contract.test.ts` — all tests pass
- [x] Integration gaps documented (if any)
- [x] STOP after completion and await operator authorization for Part E2

## Integration Gap Analysis (pre-existing knowledge)
- All 15 routes confirmed EXISTS in Part A6
- No new routes needed — frontend uses existing backend API surface
- Monitoring/Defence endpoints (Phases C/D) are contract-only — frontend has placeholder screens, no active integration needed yet
- XLSX export confirmed working (Part B2/B3/B4)

## Next Part After E1
Part E2 — Final backend verification + report (`MAINSTREET_SHIELD_FEATURE_BACKEND_REPORT.md`)