# Mainstreet Shield — MSS Agent Action Capability Inventory

**Phase:** Phase A — MSS Agent Action Layer  
**Part:** A1 — Capability Inventory  
**Repo:** `/Users/mikeolab/mainstreet-shield`  
**Status:** Created (Part A1)  
**Date:** 2026-09-12  

---

## Purpose

This inventory documents every existing backend action/route/service available to the MSS Agent action layer, organized by functional category. It is used by the backend engineer (Phase A2–A5) and the frontend agent (integration contract) to understand what backend capabilities exist, what permissions they require, and what their request/response shapes are.

**Rule:** Do not invent missing operations. Every entry below is traceable to actual code in `lib/`, `app/api/mss/`, or `prisma/schema.prisma`. If an operation is not listed here, it does not exist in the current codebase.

---

## Authentication Model (applies to all actions)

All API routes require:
1. `getSession()` — returns `{ userId, email, role, tier }` or `null` (401 if unauthenticated)
2. `requirePasswordUser(session)` — returns `{ user, needPassword }`; if `!user || needPassword`, returns 403 "password required"

Roles: `"user"`, `"admin"`  
All data is company-scoped: non-admin users see only their own company's data.

Standard error response: `{ "error": "<code_or_message> }`  
Standard statuses: 401 (unauthenticated), 403 (forbidden/password required), 404 (not found), 400 (bad request), 500 (internal error).

---

## 1. Dashboard Summaries

No dedicated dashboard summary route exists. Dashboard data is assembled by the frontend from existing routes:

| Action | Existing Service / Route | Required Permissions / Tier | Request Structure | Response Structure | Confirmation Requirements | Error States |
|--------|-------------------------|----------------------------|-------------------|-------------------|--------------------------|--------------|
| List assessment plans (dashboard summary) | `GET /api/mss/assessment/plans` <br> `lib/assessment/planner.ts: listAssessmentPlans` | Session + password user; company-scoped | None | `{ "plans": AssessmentPlan[] }` | None | 401 unauthenticated, 403 password required, 404 company_not_found |
| List workflows (dashboard summary) | `GET /api/mss/workflows` | Session required; admin sees all, non-admin sees company-scoped | Query: `companyId`, `status`, `enabled` | `Workflow[]` (with company, triggers, run count) | None | 401, 403 access denied |
| Get program scope (dashboard summary) | `GET /api/mss/programs/[id]/scope` <br> `lib/assessment/program.ts: getProgramScope` | Session required | Path param `id` | Program scope classification { eligible, excluded, restricted } | None | 401, 404 program not found |
| Get program details | `GET /api/mss/programs/[id]` | Session required | Path param `id` | Program profile { eligibleAssets, excludedAssets, restrictedAssets, policyVersion, status } | None | 401, 404 |


---

## 2. Assets and Asset Groups

| Action | Existing Service / Route | Required Permissions / Tier | Request Structure | Response Structure | Confirmation Requirements | Error States |
|--------|-------------------------|----------------------------|-------------------|-------------------|--------------------------|--------------|
| List asset groups | `GET /api/mss/asset-groups` | Session required | None | Asset group list | None | 401, 403 access denied |
| Get asset | `GET /api/mss/assets/[id]` | Session required | Path param `id` | Asset object | None | 401, 404 asset not found |
| Asset eligibility check | `lib/assessment/program.ts: isAssetEligible(program, target)` | Internal service call (no route) | Program profile + target string | `boolean` | None | N/A (service-level) |
| Asset restriction check | `lib/assessment/program.ts: isAssetRestricted(program, target)` | Internal service call (no route) | Program profile + target string | `boolean` | None | N/A (service-level) |
| Get asset restriction | `lib/assessment/program.ts: getAssetRestriction(program, target)` | Internal service call (no route) | Program profile + target string | Restriction detail or null | None | N/A (service-level) |
| Validate assets for assessment | `lib/assessment/program.ts: validateAssetsForAssessment(...)` | Internal service call (no route) | Program + asset list | `AssetValidationResult` | None | N/A (service-level) |
| Validate program scope | `lib/assessment/program.ts: validateProgramScope(...)` | Internal service call (no route) | Program + scope | `ProgramScopeValidation` | None | N/A (service-level) |
| Compute program scope fingerprint | `lib/assessment/program.ts: computeProgramScopeFingerprint(...)` | Internal service call (no route) | Scope input | Fingerprint string | None | N/A (service-level) |

**Prisma models:** `CompanyAsset`, `CompanyAssetGroup`, `Program` (eligibleAssets/excludedAssets/restrictedAssets JSON fields)

**Note:** No asset creation/update/delete routes exist under `/api/mss/`. Asset management is read-only via the routes listed above.
**Note:** No single "dashboard summary" endpoint exists. Frontend composes dashboard data from the routes above.

---

## 3. Assessment Information and Planning

| Action | Existing Service / Route | Required Permissions / Tier | Request Structure | Response Structure | Confirmation Requirements | Error States |
|--------|-------------------------|----------------------------|-------------------|-------------------|--------------------------|--------------|
| List assessment plans | `GET /api/mss/assessment/plans` <br> `lib/assessment/planner.ts: listAssessmentPlans` | Session + password user; company-scoped | None | `{ "plans": AssessmentPlan[] }` | None | 401, 403 password required, 404 company_not_found |
| Create assessment plan | `POST /api/mss/assessment/plans` <br> `lib/assessment/planner.ts: createAssessmentPlan` | Session + password user; any authenticated user | `{ "groupId": "string (required)", "objective": "string (optional)" }` | `{ "ok": true, "planId": "string", "plan": AssessmentPlan }` | None | 403 group_not_found_or_forbidden, 500 plan creation failed |
| Get assessment plan | `GET /api/mss/assessment/plans/[id]` <br> `lib/assessment/planner.ts: getAssessmentPlan` | Session + password user; company-scoped | Path param `id` | `{ "plan": AssessmentPlan }` | None | 404 plan_not_found |
| Update plan status | `PATCH /api/mss/assessment/plans/[id]` | Session + password user; any authenticated user | `{ "status": "proposed\|approved\|rejected\|executed" }` | `{ "ok": true, "status": "string" }` | Scope enforcement preserved | 400 invalid_status/scope error, 404 plan_not_found |
| Request plan approval | `POST /api/mss/assessment/plans/[id]/approve-request` <br> `lib/assessment/approval.ts: requestPlanApproval` | Session + password user; any authenticated user | None | `{ "ok": true, "approvalTokenId": "string", "expiresAt": "string", "message": "string" }` | Validates program scope before issuing token | 400 plan_not_proposed/plan_has_no_program/plan_scope_invalid, 404 plan_not_found/program_not_found/asset_group_not_found/asset_group_program_mismatch |
| Decide plan approval | `POST /api/mss/assessment/approvals/[token]/decide` <br> `lib/assessment/approval.ts: decidePlanApproval` | Session + password user; eligible approver | Approval token + decision | Approval decision result | Human approval required | 401, 403, 404 |
| Get pending approvals | `lib/assessment/approval.ts: getPendingApprovals(companyId)` | Internal service call | companyId | `EligibleApprover[]` | None | N/A (service-level) |
| Create orchestrated plan | `POST /api/mss/programs/[id]/plan` <br> `lib/assessment/orchestrator.ts: createOrchestratedPlan` | Session required | Path param `id` | Orchestrated plan { recommendations, nextAction, playbooks } | Program scope validation | 401, 404 program not found |
| Get next action | `GET /api/mss/programs/[id]/next-action` <br> `lib/assessment/orchestrator.ts: calculateNextAction` | Session required | Path param `id` | `NextAction` recommendation | None | 401, 404 |
| Recalculate next action | `POST /api/mss/programs/[id]/next-action/recalculate` <br> `lib/assessment/orchestrator.ts: recalculateNextAction` | Session required | Path param `id` | Updated `NextAction` | New evidence triggers recalc | 401, 404 |
| Get program scope | `GET /api/mss/programs/[id]/scope` <br> `lib/assessment/program.ts: getProgramScope` | Session required | Path param `id` | Scope classification | None | 401, 404 |
| List playbooks | `GET /api/mss/assessment/playbooks` <br> `lib/assessment/playbooks.ts: listPlaybooks` | Session required | None | `Playbook[]` | None | 401 |
| Get playbook | `lib/assessment/playbooks.ts: getPlaybook(playbookId)` | Internal service call | playbookId | `Playbook \| null` | None | N/A (service-level) |
| Match playbook to asset types | `lib/assessment/playbooks.ts: matchPlaybookToAssetTypes(...)` | Internal service call | Asset types | Matched playbooks | None | N/A (service-level) |

**Prisma models:** `Program`, `ProgramAssessment`, `Workflow` (assessment_plan_* workflows), `ApprovalToken`

**Note:** Assessment plan status transitions are enforced: proposed → approved/rejected; execution transitions blocked without approval.

---

## 4. Findings and Review

| Action | Existing Service / Route | Required Permissions / Tier | Request Structure | Response Structure | Confirmation Requirements | Error States |
|--------|-------------------------|----------------------------|-------------------|-------------------|--------------------------|--------------|
| List agent findings | `GET /api/mss/agent/findings` | Session required | None | Agent finding list | None | 401, 403 access denied |
| Get memory review | `GET /api/mss/memory/review` | Session required | None | Memory review list | None | 401 |
| Get specific memory review | `GET /api/mss/memory/review/[id]` | Session required | Path param `id` | Memory review detail | None | 401, 404 |
| Record assessment memory | `lib/assessment/memory.ts: recordAssessmentMemory(...)` | Internal service call | MemoryNodeInput | Recorded memory node | None | N/A (service-level) |
| Link assessment memory | `lib/assessment/memory.ts: linkAssessmentMemory(...)` | Internal service call | MemoryEdgeInput | Recorded memory edge | None | N/A (service-level) |
| Get assessment memory | `lib/assessment/memory.ts: getAssessmentMemory(...)` | Internal service call | Query params | Memory nodes | None | N/A (service-level) |
| Record human-approved lesson | `lib/assessment/memory.ts: recordHumanApprovedLesson(...)` | Internal service call | Lesson data | Recorded lesson | Human approval required | N/A (service-level) |
| Record assessment hypothesis | `lib/assessment/memory.ts: recordAssessmentHypothesis(...)` | Internal service call | Hypothesis data | Recorded hypothesis | None | N/A (service-level) |
| Record asset observation | `lib/assessment/memory.ts: recordAssetObservation(...)` | Internal service call | Observation data | Recorded observation | None | N/A (service-level) |
| Record orchestration hypothesis | `lib/assessment/orchestrator.ts: recordOrchestrationHypothesis(...)` | Internal service call | Hypothesis data | Recorded hypothesis | None | N/A (service-level) |
| Record orchestration observation | `lib/assessment/orchestrator.ts: recordOrchestrationObservation(...)` | Internal service call | Observation data | Recorded observation | None | N/A (service-level) |
| Record orchestration lesson | `lib/assessment/orchestrator.ts: recordOrchestrationLesson(...)` | Internal service call | Lesson data | Recorded lesson | None | N/A (service-level) |
| Link orchestration memory | `lib/assessment/orchestrator.ts: linkOrchestrationMemory(...)` | Internal service call | Memory link data | Linked memory | None | N/A (service-level) |
| Get orchestration memory | `lib/assessment/orchestrator.ts: getOrchestrationMemory(...)` | Internal service call | Query params | Memory nodes/edges | None | N/A (service-level) |

**Prisma models:** `AgentFinding`, `MemoryNode`, `MemoryEdge`, `MemoryReview`, `ContextDocStep`

**Note:** `AgentFinding` has no `severity` field — severity is "unclassified". No Evidence model exists; use `AgentFinding.evidence` for provenance.

---

## 5. Evidence Retrieval

| Action | Existing Service / Route | Required Permissions / Tier | Request Structure | Response Structure | Confirmation Requirements | Error States |
|--------|-------------------------|----------------------------|-------------------|-------------------|--------------------------|--------------|
| Get synthetic evidence | `lib/assessment/synthetic/evidence.ts: getSyntheticEvidence(...)` | Internal service call | Execution ID | Synthetic evidence records | None | N/A (service-level) |
| Get synthetic evidence by execution | `lib/assessment/synthetic/evidence.ts: getSyntheticEvidenceByExecution(...)` | Internal service call | Execution ID | Evidence records for execution | None | N/A (service-level) |
| Record synthetic evidence | `lib/assessment/synthetic/evidence.ts: recordSyntheticEvidence(...)` | Internal service call | Evidence data | Recorded evidence | None | N/A (service-level) |
| Get report documents | `GET /api/mss/agent/report-documents` | Session required | None | Report document list | None | 401 |
| Get report document | `GET /api/mss/agent/report-documents/[id]` | Session required | Path param `id` | Report document detail | None | 401, 404 |
| Create report document | `POST /api/mss/agent/report-documents` | Session required | Report document data | Created report document | None | 401 |
| Export report document | `POST /api/mss/agent/report-documents/[id]/export` | Session required | Path param `id` | Exported report | None | 401, 404 |

**Prisma models:** `ReportDocument`

**Note:** No Evidence model exists in Prisma. Evidence is stored via `AgentFinding.evidence` (JSON) and `lib/assessment/synthetic/evidence.ts` (synthetic execution evidence only).

---

## 6. Workflow Management

| Action | Existing Service / Route | Required Permissions / Tier | Request Structure | Response Structure | Confirmation Requirements | Error States |
|--------|-------------------------|----------------------------|-------------------|-------------------|--------------------------|--------------|
| List workflows | `GET /api/mss/workflows` | Session required; admin sees all, non-admin sees company-scoped | Query: `companyId`, `status`, `enabled` | `Workflow[]` (with company, triggers, _count of runs) | None | 401, 403 access denied |
| Create workflow | `POST /api/mss/workflows` | Session required; any authenticated user (company-scoped for non-admin) | `{ "name": "string (required)", "description": "string (optional)", "companyId": "string (admin only)", "triggerCron": "string (optional)", "steps": "array (optional)" }` | `Workflow` object | None | 401 |
| Get workflow detail | `GET /api/mss/workflows/[id]` | Session required; company-scoped | Path param `id` | `Workflow` object (with triggers, steps, run count) | None | 401, 403 access denied, 404 workflow not found |
| Update workflow | `POST /api/mss/workflows/[id]` | Session required; company-scoped | Path param `id` + `{ "name", "description", "agent_prompt": "string (JSON)", "status": "string" }` | Updated `Workflow` object | Phase 5G-2A.2: agent_prompt update on assessment_plan_* workflows validates program scope | 400 invalid_agent_prompt/plan_has_no_program/asset_group_program_mismatch/plan_scope_invalid, 403, 404 |
| Update workflow (name/desc only) | `PUT /api/mss/workflows/[id]` | Session required; company-scoped | Query: `id` + `{ "name", "description" }` | Updated workflow | None | 403, 404 |
| Delete workflow | `DELETE /api/mss/workflows/[id]` | Session required; company-scoped | Query: `id` | `{ "ok": true }` | Cascades to triggers, steps, runs | 401, 403, 404 |
| List workflow triggers | `GET /api/mss/workflow-triggers` <br> `GET /api/mss/workflows/triggers` | Session required | None | Workflow trigger list | None | 401 |
| Get workflow asset | `GET /api/mss/workflows/asset` | Session required | None | Workflow asset data | None | 401 |
| List workflow runs | `GET /api/mss/workflows/runs` | Session required | None | Workflow run list | None | 401 |
| Get run messages | `GET /api/mss/workflows/runs/[runId]/messages` | Session required | Path param `runId` | Run messages | None | 401, 404 |
| Skip run | `POST /api/mss/workflows/runs/skip` | Session required | Skip data | Skip result | None | 401 |
| Run workflow | `POST /api/mss/workflows/[id]/run` | Session required | Path param `id` | Run initiation result | None | 401, 404 |

**Prisma models:** `Workflow`, `WorkflowStep`, `WorkflowTrigger`, `WorkflowRun`, `WorkflowRunStep`

---

## 7. Reports and Export

| Action | Existing Service / Route | Required Permissions / Tier | Request Structure | Response Structure | Confirmation Requirements | Error States |
|--------|-------------------------|----------------------------|-------------------|-------------------|--------------------------|--------------|
| Generate synthetic report | `lib/assessment/synthetic/report.ts: generateSyntheticReport(...)` | Internal service call | Execution data | Synthetic report | None | N/A (service-level) |
| List report documents | `GET /api/mss/agent/report-documents` | Session required | None | Report document list | None | 401 |
| Get report document | `GET /api/mss/agent/report-documents/[id]` | Session required | Path param `id` | Report document detail | None | 401, 404 |
| Create report document | `POST /api/mss/agent/report-documents` | Session required | Report document data | Created report document | None | 401 |
| Export report document | `POST /api/mss/agent/report-documents/[id]/export` | Session required | Path param `id` | Exported report | None | 401, 404 |
| List framework modules | `GET /api/mss/framework/modules` | Session required | None | Framework module list | None | 401 |
| List framework results | `GET /api/mss/framework/results` | Session required | None | Framework result list | None | 401 |

**Prisma models:** `ReportDocument`

**Note:** `lib/reports/excel-export.ts` is NOT YET IMPLEMENTED (Phase B work). No Excel export capability exists currently.

---

## 8. Integration Status

| Action | Existing Service / Route | Required Permissions / Tier | Request Structure | Response Structure | Confirmation Requirements | Error States |
|--------|-------------------------|----------------------------|-------------------|-------------------|--------------------------|--------------|
| MSS Agent session (VM access) | `GET /api/mss/agent` <br> `lib/mss-agent.ts: GET` | Session required | None | `{ sessionId, vmId, sshHost, sshPort, sshUser, vncPort, vncPassword, mssToken, state }` | VM must be running | 401 unauthenticated, 404 no VM found, 409 VM not running |
| Approve destructive command | `POST /api/mss/agent` <br> `lib/mss-agent.ts: POST` | Session required | `{ "sessionId": "string", "command": "string" }` | `{ ok: true, approved: true, command }` or `{ ok: true, note: "command not destructive..." }` | Human approval required for destructive commands | 401, 400 sessionId/command required |
| MSS Agent chat | `POST /api/mss/agent/chat` | Session required | Chat message data | Chat response | None | 401 |
| MSS Agent context | `GET /api/mss/agent/context` | Session required | None | Agent context | None | 401 |
| MSS Agent events | `GET /api/mss/agent/events` | Session required | None | Agent events | None | 401 |
| MSS Agent internal events | `POST /api/mss/agent/events/internal` | Session required | Event data | Event result | None | 401 |
| MSS Agent sessions | `GET /api/mss/agent/sessions` | Session required | None | Session list | None | 401 |
| Get agent session | `GET /api/mss/agent/sessions/[id]` | Session required | Path param `id` | Session detail | None | 401, 404 |
| Session messages | `GET /api/mss/agent/sessions/[id]/messages` | Session required | Path param `id` | Message list | None | 401, 404 |
| Agent workflow | `POST /api/mss/agent/workflow` | Session required | Workflow data | Workflow result | None | 401 |
| Ask user | `POST /api/mss/ask-user` | Session required | User prompt data | User response | Human confirmation required | 401 |
| Complete | `POST /api/mss/complete` | Session required | Completion data | Completion result | None | 401 |

**Prisma models:** `MssAgentSession`, `ClineAgentMessage`, `ContextDocStep`, `ShieldLinuxVM`, `VncAccess`

**Note:** `lib/clin/cline-session.ts` handles Cline session credential identity/fingerprint check before `core.send()`, session ownership check before upsert, and `resetCline()` after device-auth connect/poll and on logout. No public `compact()` method available (@cline/sdk 0.2.0) → compact disabled.

---

## 9. Administration Functions

| Action | Existing Service / Route | Required Permissions / Tier | Request Structure | Response Structure | Confirmation Requirements | Error States |
|--------|-------------------------|----------------------------|-------------------|-------------------|--------------------------|--------------|
| Require admin | `lib/auth.ts: requireAdmin(session)` | Admin role only | Session | Throws "admin required" if not admin | None | 403 (via caller) |
| Get eligible approvers | `lib/assessment/approval.ts: getEligibleApprovers(companyId)` | Internal service call | companyId | `EligibleApprover[]` | None | N/A (service-level) |
| Invalidate plan approval | `lib/assessment/approval.ts: invalidatePlanApproval(planId, companyId)` | Internal service call | planId + companyId | Invalidated approval | Admin-level operation | N/A (service-level) |
| Revoke orchestrated approval | `lib/assessment/orchestrator.ts: revokeOrchestratedApproval(...)` | Internal service call | Plan/orchestration data | Revoked approval | Admin-level operation | N/A (service-level) |
| Mark orchestrated plan executed | `lib/assessment/orchestrator.ts: markOrchestratedPlanExecuted(...)` | Internal service call | Plan data | Marked executed | Execution confirmation | N/A (service-level) |
| Execute orchestrated plan | `lib/assessment/orchestrator.ts: executeOrchestratedPlan(...)` | Internal service call | Plan data | Execution result | Approval must be asserted first | N/A (service-level) |
| Set kill switch | `lib/assessment/synthetic/kill-switch.ts: setKillSwitch(...)` | Internal service call | Kill switch state | Kill switch state | Emergency stop authorization | N/A (service-level) |
| Clear kill switch | `lib/assessment/synthetic/kill-switch.ts: clearKillSwitch(...)` | Internal service call | Kill switch state | Kill switch state | Emergency stop authorization | N/A (service-level) |
| Check kill switch authorization | `lib/assessment/synthetic/kill-switch.ts: isAuthorizedForKillSwitch(...)` | Internal service call | User context | Boolean authorization | None | N/A (service-level) |
| Get kill switch state | `lib/assessment/synthetic/kill-switch.ts: getKillSwitchState(...)` | Internal service call | None | `KillSwitchState` | None | N/A (service-level) |
| Cancel synthetic execution | `lib/assessment/synthetic/execution.ts: cancelSyntheticExecution(...)` | Internal service call | Execution ID | Cancelled result | None | N/A (service-level) |
| Finalize synthetic execution | `lib/assessment/synthetic/execution.ts: finalizeSyntheticExecution(...)` | Internal service call | Execution ID | Finalized result | None | N/A (service-level) |

**Prisma models:** `ShieldKillSwitch`, `ApprovalToken`, `User`, `Company`

**Note:** No dedicated admin API routes exist under `/api/mss/admin/`. Admin functions are service-level calls gated by `requireAdmin(session)` or performed through existing workflow/approval routes.

---

## Data NOT Available (Honest Unavailable States)

| Item | Status | Notes |
|------|--------|-------|
| Evidence model | Not available | No Evidence model in Prisma; use `AgentFinding.evidence` for provenance |
| Integration model | Not available | No Integration model exists |
| Webhook model | Not available | No Webhook model exists |
| AuditLog model | Not available | Use workflow runs for activity tracking |
| AgentFinding severity field | Not available | Severity is "unclassified" |
| Excel export | NOT YET IMPLEMENTED | `lib/reports/excel-export.ts` is Phase B work |
| File upload API | Not available | Attachment handling is frontend-side only |
| SSE/WebSocket streaming | Not available | All routes are `dynamic = "force-dynamic"`; no streaming |
| Dashboard summary endpoint | Not available | Frontend composes from existing routes |
| Asset CRUD routes | Not available | Asset management is read-only via existing routes |
| Dedicated admin API routes | Not available | Admin functions are service-level or via existing routes |

---

## Integration Rules for Frontend Agent

1. **Do not modify backend files** — all backend files are owned by the backend engineer
2. **Additive API changes only** — if frontend needs a new endpoint, request it; do not modify existing routes
3. **No Prisma schema changes** — without operator approval
4. **Preserve API contracts** — request/response shapes must remain stable
5. **Company-scoped access** — all data filtered by user's company
6. **Role gating** — admin vs user distinctions enforced on backend
7. **Synthetic results are labelled** — `syntheticLabel: true` on all synthetic execution/evidence/report objects
8. **No invented fields** — use only documented fields above

---

## Traceability

Every entry above is traceable to:

- `app/api/mss/*` — route handlers (33 files under `/api/mss/`)
- `lib/assessment/program.ts` — program scope, fingerprint, eligibility
- `lib/assessment/approval.ts` — approval verification, tokens
- `lib/assessment/orchestrator.ts` — assessment orchestration
- `lib/assessment/planner.ts` — assessment planning
- `lib/assessment/memory.ts` — assessment memory
- `lib/assessment/playbooks.ts` — playbook management
- `lib/assessment/synthetic/*.ts` — synthetic execution, evidence, report, kill-switch
- `lib/mss-agent.ts` — MSS Agent VM session management
- `lib/auth.ts` — authentication helpers
- `prisma/schema.prisma` — 34 data models
- `task/PARALLEL_INTEGRATION_CONTRACT.md` — existing API contract reference

**No operations were invented.** All entries reflect existing code.