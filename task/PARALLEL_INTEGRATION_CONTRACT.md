# Mainstreet Shield — Parallel Integration Contract

**Purpose:** Documents all existing backend API routes for frontend agent coordination.  
**Owner:** Backend engineer (this agent). Frontend agent must NOT modify backend files.  
**Constraint:** Additive changes only; backward-compatible. No Prisma schema changes without operator approval.  
**Base:** All routes under `/api/mss/`

---

## Authentication Model

All API routes require:
1. `getSession()` — returns `{ userId, role }` or `null`
2. `requirePasswordUser(session)` — returns `{ user, needPassword }`; if `!user || needPassword`, returns 403 "password required"

Roles: `"user"`, `"admin"`

## Error Response Format (all routes)

```json
{ "error": "<error_code_or_message>" }
```

Standard HTTP statuses: 401 (unauthenticated), 403 (password required / forbidden), 404 (not found), 400 (bad request), 500 (internal error).

---

## API Route Inventory

### 1. Assessment Plans

#### GET /api/mss/assessment/plans
List assessment plans for the user's company.

**Auth:** Session + password user required  
**Role:** Any authenticated user (company-scoped)  
**Query params:** None  
**Response 200:** `{ "plans": AssessmentPlan[] }`  
**Response 401:** `{ "error": "unauthenticated" }`  
**Response 403:** `{ "error": "password required" }`  
**Response 404:** `{ "error": "company_not_found" }`

#### POST /api/mss/assessment/plans
Create a new assessment plan for an asset group.

**Auth:** Session + password user required  
**Role:** Any authenticated user  
**Body:**
```json
{ "groupId": "string (required)", "objective": "string (optional)" }
```
**Response 201:** `{ "ok": true, "planId": "string", "plan": AssessmentPlan }`  
**Response 403:** `{ "error": "group_not_found_or_forbidden" }`  
**Response 500:** `{ "error": "plan creation failed" }`

#### GET /api/mss/assessment/plans/[id]
Retrieve a specific assessment plan.

**Auth:** Session + password user required  
**Role:** Company-scoped  
**Response 200:** `{ "plan": AssessmentPlan }`  
**Response 404:** `{ "error": "plan_not_found" }`

#### PATCH /api/mss/assessment/plans/[id]
Update plan status (proposed → approved/rejected; execution transitions blocked).

**Auth:** Session + password user required  
**Role:** Any authenticated user  
**Body:** `{ "status": "proposed" | "approved" | "rejected" | "executed" }`  
**Response 200:** `{ "ok": true, "status": "string" }`  
**Response 400:** `{ "error": "invalid_status" }` or scope/enforcement error  
**Response 404:** `{ "error": "plan_not_found" }`

#### POST /api/mss/assessment/plans/[id]/approve-request
Request human approval for a proposed plan. Validates program scope before issuing token.

**Auth:** Session + password user required  
**Role:** Any authenticated user  
**Body:** None  
**Response 201:** `{ "ok": true, "approvalTokenId": "string", "expiresAt": "string", "message": "string" }`  
**Response 400:** `{ "error": "plan_not_proposed" | "plan_has_no_program" | "plan_scope_invalid" }`  
**Response 404:** `{ "error": "plan_not_found" | "program_not_found" | "asset_group_not_found" | "asset_group_program_mismatch" }`

---

### 2. Workflows

#### GET /api/mss/workflows
List workflows with optional company/status/enabled filters.

**Auth:** Session required  
**Role:** Admin sees all; non-admin sees company-scoped  
**Query params:** `companyId`, `status`, `enabled`  
**Response 200:** `Workflow[]` (with company, workflowTriggers, _count of runs)

#### POST /api/mss/workflows
Create a new workflow (starts as "draft").

**Auth:** Session required  
**Role:** Any authenticated user (company-scoped for non-admin)  
**Body:** `{ "name": "string (required)", "description": "string (optional)", "companyId": "string (admin only)", "triggerCron": "string (optional)", "steps": "array (optional)" }`  
**Response 201:** `Workflow` object

#### GET /api/mss/workflows/[id]
Workflow detail with triggers, steps, run count.

**Auth:** Session required  
**Role:** Company-scoped  
**Response 200:** `Workflow` object  
**Response 403:** `{ "error": "access denied" }`

#### POST /api/mss/workflows/[id]
Update workflow (name, description, agent_prompt, status).  
**Phase 5G-2A.2:** If updating `assessment_plan_*` workflow's `agent_prompt`, validates program scope.

**Auth:** Session required  
**Role:** Company-scoped  
**Body:** `{ "name": "string", "description": "string", "agent_prompt": "string (JSON)", "status": "string" }`  
**Response 200:** Updated `Workflow` object  
**Response 400:** `{ "error": "invalid_agent_prompt" | "plan_has_no_program" | "asset_group_program_mismatch" | "plan_scope_invalid" }`  
**Response 403:** `{ "error": "access denied" }`  
**Response 404:** `{ "error": "workflow not found" }`

#### PUT /api/mss/workflows/[id]
Update workflow name/description (via search param `?id=`).

**Auth:** Session required  
**Role:** Company-scoped  
**Query params:** `id`  
**Body:** `{ "name": "string", "description": "string" }`  
**Response 200:** Updated workflow  
**Response 403:** `{ "error": "access denied" }`  
**Response 404:** `{ "error": "workflow not found" }`

#### DELETE /api/mss/workflows/[id]
Delete workflow (cascades to triggers, steps, runs).

**Auth:** Session required  
**Role:** Company-scoped  
**Query params:** `id`  
**Response 200:** `{ "ok": true }`

---

### 3. Programs (Bumble Program Management)

#### GET /api/mss/programs/[id]
Get program details.

**Auth:** Session required  
**Response:** Program profile (eligibleAssets, excludedAssets, restrictedAssets, policyVersion, etc.)

#### POST /api/mss/programs/[id]/plan
Create orchestrated assessment plan from a program.

#### GET /api/mss/programs/[id]/next-action
Get recommended next action for a plan.

#### POST /api/mss/programs/[id]/next-action/recalculate
Recalculate next action after new evidence.

#### GET /api/mss/programs/[id]/scope
Get program scope classification.

---

### 4. Other API Areas (non-MSS)

- `/api/auth/` — authentication
- `/api/admin/` — admin functions
- `/api/clin/` — Cline integration
- `/api/assets/` — general assets
- `/api/company/` — company management
- `/api/settings/` — settings
- `/api/shield/` — lab console
- `/api/vnc-access/` — VNC access

---

## Data Models (Key Fields for Frontend)

### AssessmentPlan
- `planId`, `companyId`, `groupId`, `objective`, `status` ("proposed"|"approved"|"rejected"|"executed"), `scope` { included[], excluded[], restrictions[] }, `selectedPlaybooks[]`, `relevantModules[]`, `assessmentObjective`, `createdAt`, `updatedAt`

### Workflow
- `id`, `name`, `description`, `companyId`, `createdById`, `status` ("draft"|"active"|"paused"|"completed"), `agentPrompt` (JSON string), `createdAt`, `updatedAt`

### SyntheticExecutionResult
- `executionId`, `playbookId`, `playbookVersion`, `status` ("pending"|"running"|"completed"|"failed"|"cancelled"|"blocked"), `startedAt`, `endedAt`, `stages[]`, `overallOutcome` ("pass"|"fail"|"incomplete"), `cleanupCompleted`, `syntheticLabel: true`

### KillSwitchState
- `id`, `frozen` (boolean), `reason`, `frozenBy`, `frozenAt`, `updatedAt`

---

## Data NOT Available (Honest Unavailable States)

- No Evidence model (use AgentFinding.evidence for provenance)
- No Integration model
- No Webhook model
- No AuditLog model (use workflow runs for activity tracking)
- AgentFinding has no severity field → "unclassified"

## Streaming Behavior

All routes are `export const dynamic = "force-dynamic"` where applicable. No SSE/WebSocket streaming currently implemented.

## File Upload Behavior

No file upload API routes currently exist. Attachment handling is frontend-side only (per frontend agent's defect C).

## Cline Session Behavior

- `lib/clin/cline-session.ts`: credential identity/fingerprint check before `core.send()`
- Session ownership check before upsert
- `sendClineMessage` validates session ownership + provider identity
- `resetCline()` after successful device-auth connect/poll AND on logout

## Context Usage

- No public `compact()` method available (@cline/sdk 0.2.0) → compact disabled
- Real SDK meter: `getAccumulatedUsage`, `getCurrentContextSize`, `summarizeUsageFromMessages`, `accumulateUsageTotals`

---

## Integration Rules for Frontend Agent

1. **Do not modify backend files** — all backend files are owned by this agent
2. **Additive API changes only** — if frontend needs a new endpoint, request it; do not modify existing routes
3. **No Prisma schema changes** — without operator approval
4. **Preserve API contracts** — request/response shapes must remain stable
5. **Company-scoped access** — all data filtered by user's company
6. **Role gating** — admin vs user distinctions enforced on backend
7. **Synthetic results are labelled** — `syntheticLabel: true` on all synthetic execution/evidence/report objects
8. **No invented fields** — use only documented fields above