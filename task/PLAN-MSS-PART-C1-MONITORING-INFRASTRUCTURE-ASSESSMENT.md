# Part C1 — Monitoring Infrastructure Assessment — Plan

**Objective:** Assess existing monitoring infrastructure in the MSS codebase — document what exists, what's missing, and gaps for C2 (capability contract) and C3 (tests + frontend handoff).

## Files to create
1. `task/PLAN-MSS-PART-C1-MONITORING-INFRASTRUCTURE-ASSESSMENT.md` — this plan document
2. `task/MSS_MONITORING_INFRASTRUCTURE_ASSESSMENT.md` — full assessment report

## Scope (C1 only — assessment, no implementation)
- Existing monitoring-related files and routes
- Health checks, metrics, alerting
- Kill switch / emergency stop
- Admin infrastructure API
- What does NOT exist (gaps)

## Dependencies (verified in code)
- `lib/admin-infrastructure.ts` — `getServiceState()`, `controlService()` via systemctl
- `app/api/admin/infrastructure/route.ts` — GET/POST admin infrastructure (stats, VMs, kill switch, audit log)
- `lib/admin-settings.ts` — monitoring thresholds (ramWarnPct, ramHardPct, etc.)
- `lib/assessment/synthetic/kill-switch.ts` — emergency stop
- `prisma/schema.prisma` — `shieldKillSwitch`, `shieldLinuxVM`, `infraActionLog`, `shieldSettings` models
- `app/api/shield/linux-vm/status/route.ts` — VM status endpoint
- `app/api/mss/agent/events/route.ts` — agent event stream

## Risks
| Risk | Mitigation |
|------|------------|
| Confusing MSS app monitoring with VM service monitoring | Clearly distinguish Next.js app health from `mainstreet-shield-vm.service` state |
| Assuming monitoring exists when it doesn't | Only document verified code — no assumptions |
| Suggesting third-party monitoring (Sentry/Prometheus) without approval | Flag as recommendation only, no implementation |
| Prisma schema changes for monitoring models | No schema changes without explicit operator approval |

## Acceptance Criteria
- [x] `task/MSS_MONITORING_INFRASTRUCTURE_ASSESSMENT.md` exists
- [x] Existing monitoring infrastructure documented (what exists)
- [x] Gaps identified (what's missing — health endpoint, metrics, alerting)
- [x] No Prisma schema changes recommended without approval flagged
- [x] `npx tsc --noEmit` passes clean — zero errors from new files
- [x] STOP after completion and await operator authorization for Part C2

## Next Part
Part C1 complete — await operator authorization for Part C2 (Monitoring capability contract).