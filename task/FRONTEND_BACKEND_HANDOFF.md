# Mainstreet Shield — Frontend/Backend Handoff

**To:** Frontend agent (independent UI/UX redesign)  
**From:** Backend engineer (this agent)  
**Purpose:** Notify frontend agent of backend readiness and integration contracts.  
**Backend commit:** `78b9ca9` (Phase 5G-4: End-to-end synthetic assessment rehearsal)  
**VPS:** `207.244.224.57`, service `active`, health `HTTP 200`

## Backend Status

Phase 5G work (5G-1 through 5G-4) is complete and protected. All Phase 5G files are off-limits to frontend modifications (see `task/PARALLEL_BACKEND_STATUS.md` and `task/STEPS-MSS-UI-UX-REDESIGN.md` line 19-24).

## Integration Contract

Full API documentation is in `task/PARALLEL_INTEGRATION_CONTRACT.md`. Key points:

- All MSS routes under `/api/mss/`
- Authentication: `getSession()` + `requirePasswordUser(session)`
- Roles: `"user"`, `"admin"`
- All data company-scoped
- No file upload API routes (frontend handles attachments per defect C)
- No SSE/WebSocket streaming
- Synthetic results labelled `syntheticLabel: true`
- Additive changes only; backward-compatible

## Files Frontend Agent May Modify (UI/UX Only)

- `app/layout.tsx`
- `app/page.tsx`
- `app/dashboard/**`
- `app/shield/**` (Tier 5 Lab Console)
- `app/globals.css`
- Components, themes, sidebar, navigation, chat layout
- Per `task/STEPS-MSS-UI-UX-REDESIGN.md` (14 stops)

## Files Frontend Agent Must NOT Modify

All Phase 5G protected files (see `task/STEPS-MSS-UI-UX-REDESIGN.md` lines 19-24):
- `app/api/mss/assessment/plans/[id]/approve-request/route.ts`
- `app/api/mss/workflows/[id]/route.ts`
- `lib/assessment/approval.ts`, `lib/assessment/orchestrator.ts`, `lib/assessment/planner.ts`, `lib/assessment/program.ts`
- Phase 5G reports, `framework/`, `lib/assessment/synthetic/`, `scripts/phase5g2b_*.sql`, new Phase 5G tests
- `tests/phase5g4-end-to-end-rehearsal.test.ts`

## API Capabilities Available to Frontend

| Capability | Route | Method | Auth |
|------------|-------|--------|------|
| List assessment plans | `/api/mss/assessment/plans` | GET | Session + password |
| Create assessment plan | `/api/mss/assessment/plans` | POST | Session + password |
| Get assessment plan | `/api/mss/assessment/plans/[id]` | GET | Session + password |
| Update plan status | `/api/mss/assessment/plans/[id]` | PATCH | Session + password |
| Request plan approval | `/api/mss/assessment/plans/[id]/approve-request` | POST | Session + password |
| List workflows | `/api/mss/workflows` | GET | Session |
| Create workflow | `/api/mss/workflows` | POST | Session |
| Get workflow | `/api/mss/workflows/[id]` | GET | Session |
| Update workflow | `/api/mss/workflows/[id]` | POST | Session |
| Update workflow (PUT) | `/api/mss/workflows/[id]` | PUT | Session |
| Delete workflow | `/api/mss/workflows/[id]` | DELETE | Session |
| Get program | `/api/mss/programs/[id]` | GET | Session |
| Create program plan | `/api/mss/programs/[id]/plan` | POST | Session |
| Program next action | `/api/mss/programs/[id]/next-action` | GET | Session |
| Program scope | `/api/mss/programs/[id]/scope` | GET | Session |

## Data NOT Available (Honest Unavailable States)

- No Evidence model → use `AgentFinding.evidence` for provenance
- No Integration model
- No Webhook model
- No AuditLog model → use workflow runs for activity tracking
- AgentFinding has no severity → "unclassified"

## Context Usage / Cline

- No public `compact()` method → compact disabled
- Real SDK meter available: `getAccumulatedUsage`, `getCurrentContextSize`, `summarizeUsageFromMessages`, `accumulateUsageTotals`
- Cline session ownership validation in `lib/clin/cline-session.ts`

## Deployment

- Backend only deploys when frontend agent hands off completed implementation
- Operator authorizes coordinated deployment
- No restart/commit/push without operator direction

## Questions / Coordination

If frontend needs a new backend endpoint: request it via this agent. Do not modify backend files directly.