# Part C2 — Monitoring Capability Contract

## Objective

Create `task/MSS_MONITORING_CAPABILITY_CONTRACT.md` — the monitoring capability contract that defines all monitoring-related backend APIs, their request/response structures, auth/scoping requirements, error states, and frontend contract implications. Assessment only — no implementation.

## Files to Create (Part C2)

- `task/MSS_MONITORING_CAPABILITY_CONTRACT.md` — monitoring capability contract document

## Dependencies (verified in code)

- `lib/admin-infrastructure.ts` — `getServiceState()`, `controlService()` for `mainstreet-shield-vm.service`
- `lib/admin-settings.ts` — `getAdminSettings()` (hardcoded thresholds)
- `app/api/admin/infrastructure/route.ts` — GET/POST admin infrastructure API
- `lib/auth.ts` — `getSession`, `createSession`, `requirePasswordUser`, `requireAdmin`
- `lib/db.ts` — Prisma client
- `prisma/schema.prisma` — `ShieldKillSwitch`, `InfraActionLog`, `ShieldLinuxVM` models
- `task/MSS_MONITORING_INFRASTRUCTURE_ASSESSMENT.md` — C1 assessment output (gaps identified)
- `task/PARALLEL_INTEGRATION_CONTRACT.md` — existing API contract reference

## Risks

| Risk | Mitigation |
|------|-----------|
| Designing endpoints that duplicate existing infrastructure routes | Map every proposed endpoint to existing `app/api/admin/*` or `app/api/shield/*` routes; only add what's missing |
| Prisma schema changes needed | Contract must use existing models only (`ShieldKillSwitch`, `InfraActionLog`, `ShieldLinuxVM`); any new model = blocker requiring operator approval |
| Weakening kill-switch or auth controls | All monitoring endpoints must preserve `requirePasswordUser` + company-scoping; kill-switch state is read-only from monitoring perspective |
| Exposing sensitive server info | Health/metrics endpoints must not leak credentials, connection strings, or internal IP addresses |
| No third-party integrations | No Sentry, Prometheus, or other external monitoring — contract defines internal APIs only |

## Acceptance Criteria

- [ ] `task/MSS_MONITORING_CAPABILITY_CONTRACT.md` exists
- [ ] Contract covers: health endpoint, metrics endpoint, alert configuration, asset monitoring, activity monitoring, kill-switch status, VM/service status
- [ ] Each endpoint: path, method, auth model, request/response structure, company-scoping, error states
- [ ] Auth pattern: `getSession()` + `requirePasswordUser(session)` (401/403) — same as all `/api/mss/` routes
- [ ] Error format: `{ "error": "<code>" }` — same convention as existing routes
- [ ] No Prisma schema changes required (uses existing models only)
- [ ] No Phase 5G file modifications
- [ ] STOP after completion and await operator authorization for Part C3

## Blockers

None anticipated.

## Next Part

Part C3 — Monitoring tests + frontend handoff (awaiting operator authorization).