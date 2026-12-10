# Part D2 — Defence Capability Contract Plan

## Objective
Create `task/MSS_DEFENCE_CAPABILITY_CONTRACT.md` — defence capability contract defining all defence-related backend APIs, request/response structures, auth/scoping requirements, error states, and frontend contract implications. Assessment/contract only — no implementation.

## Files to create (Part D2)
- `task/MSS_DEFENCE_CAPABILITY_CONTRACT.md` — defence capability contract document

## Dependencies (verified in D1 assessment)
- `lib/rate-limit.ts` — rate limiting (login/signup/password only)
- `lib/assessment/synthetic/kill-switch.ts` — kill switch state + operations
- `prisma/schema.prisma` — `AgentFinding`, `MemoryNode`, `MemoryEdge`, `MemoryReview`, `Notification`, `ShieldKillSwitch`, `InfraActionLog` models
- `framework/playbooks/*.json` — 4 synthetic playbooks
- `task/MSS_DEFENCE_CAPABILITY_ASSESSMENT.md` — Part D1 output

## Risks
| Risk | Mitigation |
|------|-----------|
| No Prisma models for defence-specific entities (SecurityRecommendation, ThreatDetection, etc.) | Contract uses existing models only; missing models flagged as gaps for future phases |
| Inventing operations not backed by existing services | Every contract endpoint delegates to existing code paths only |
| Modifying protected Phase 5G files | No changes to `lib/assessment/*.ts` or `app/api/mss/*.ts` |
| Weakening kill-switch enforcement | Kill-switch remains read-only in contract; freeze/clear not exposed via new endpoints |

## Acceptance Criteria
- [x] `task/MSS_DEFENCE_CAPABILITY_CONTRACT.md` exists covering defence capability contract
- [x] Contract endpoints defined (GET-only, under `/api/mss/defence/*`)
- [x] Auth model specified (session + password user; requireAdmin for admin endpoints)
- [x] Company scoping specified (user's company; admin override)
- [x] Error format specified (`{ "error": "<code>" }`)
- [x] Delegation targets verified against existing code (kill-switch, findings, memory, notifications, rate limiting, playbooks)
- [x] No Prisma schema changes required
- [x] No Phase 5G file modifications required
- [x] `npx tsc --noEmit` passes clean (markdown only)
- [x] STOP after completion and await operator authorization for Part D3
