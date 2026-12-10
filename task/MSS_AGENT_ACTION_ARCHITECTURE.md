# Mainstreet Shield — MSS Agent Action Architecture

**Phase:** Phase A — MSS Agent Action Layer
**Part:** A2 — Agent action architecture design
**Repo:** `/Users/mikeolab/mainstreet-shield`
**Target file:** `lib/assessment/agent-actions.ts` (NOT YET IMPLEMENTED — new file)
**Status:** DESIGN
**Date:** 2026-09-12

---

## 1. Purpose

The MSS Agent Action Layer (`lib/assessment/agent-actions.ts`) is the coordination layer between the MSS Agent (frontend chat interface) and the existing backend services. It provides typed action entry points that the MSS Agent can invoke, preserving all existing enforcement boundaries:

- Assessment scope enforcement (`isAssetEligible`, `validateProgramScope`, `assertPlanScopeValid`)
- Approval enforcement (`verifyPlanApproval`, `assertPlanExecutionAllowed`)
- Authentication (`getSession`, `requirePasswordUser`)
- Role/tier gating (`requireAdmin`, user vs admin)
- Emergency stop (kill-switch: `isSyntheticExecutionBlocked`, `isAuthorizedForKillSwitch`)
- Company-scoped data access

**agent-actions.ts is a thin orchestration layer.** It delegates all business logic to existing services in `lib/assessment/`. It does NOT re-implement scope validation, approval logic, or execution engines.

---

## 2. Design Principles

| Principle | Rule |
|-----------|------|
| Thin orchestration | `agent-actions.ts` calls existing service functions; it does not duplicate business logic |
| No new Prisma models | Reuses existing models only (User, Program, CompanyAsset, CompanyAssetGroup, Workflow, WorkflowRun, AgentFinding, ReportDocument, MemoryNode, ApprovalToken, ProgramAssessment, ShieldKillSwitch, Notification) |
| No modifications to Phase 5G files | `agent-actions.ts` is a new file; existing `lib/assessment/*.ts` files are protected |
| Fail-closed enforcement | Every action verifies scope, approval, and kill-switch before proceeding; failures throw and block execution |
| Human confirmation required | Destructive or approval-gated actions require explicit human confirmation (ask-user pattern) |
| Audit trail | Every agent action is recorded via `recordAssessmentMemory` (agent authority) or `recordHumanApprovedLesson` (human authority) |
| Company-scoped | All actions filter by the caller's companyId |
| Role-gated | Admin-only actions explicitly check `requireAdmin(session)` |
| No live third-party testing | All synthetic execution uses locally-owned fixtures only |

---

## 3. Module Structure

```
lib/assessment/agent-actions.ts
├── Types (ActionInput / ActionOutput for each action)
├── Session & permission helpers (requireSession, requireCompanyScoped, requireAdmin)
├── Audit helpers (recordAgentAction, recordHumanConfirmedAction)
├── Action groups:
│   ├── Assessment plan actions (create, request-approval, get-next-action, update-status)
│   ├── Scope & eligibility actions (validate-assets, check-eligibility, get-scope)
│   ├── Orchestration actions (create-orchestrated-plan, execute, revoke, mark-executed)
│   ├── Synthetic execution actions (start, execute-stage, cancel, finalize, get-result, get-authorization)
│   ├── Evidence & report actions (get-evidence, generate-report, list-report-documents)
│   ├── Memory actions (record-observation, record-hypothesis, record-lesson, link-memory, get-memory)
│   ├── Workflow actions (create, update, delete, run, skip)
│   ├── Admin actions (kill-switch freeze/clear, invalidate-approval, get-pending-approvals)
│   └── Confirmation actions (ask-user, approve-destructive-command)
└── Error handling (standardized agent action errors)
```

---

## 4. Session & Permission Helpers

### requireAuthenticatedSession(session)
- Calls `getSession()` internally if session not provided
- Throws 401 if null
- Returns the validated Session

### requirePasswordUser(session)
- Calls `requirePasswordUser(session)` from `lib/auth.ts`
- Throws 403 if `!user || needPassword`
- Returns `{ user, companyId }`

### requireCompanyScopedAction(session, companyId)
- Verifies the acting user's company matches the requested companyId (unless admin)
- Admin can act across companies; non-admin is restricted to their own company

### requireAdminAction(session)
- Calls `requireAdmin(session)` from `lib/auth.ts`
- Throws 403 if not admin

---

## 5. Action Signatures

Each action below maps to existing service functions. Input/output types are defined in TypeScript.

### 5.1 Assessment Plan Actions

#### createAssessmentPlan
**Input:** `{ companyId, groupId, objective?, programId?, createdById }`
**Output:** `{ planId, plan: AssessmentPlan }`
**Delegates to:** `planner.ts: createAssessmentPlan`
**Permissions:** Session + password user; company-scoped
**Confirmation:** None
**Error states:** 400 group_not_found, 403 forbidden, 500 plan_creation_failed

#### requestPlanApproval
**Input:** `{ planId, companyId, requestingUserId, reviewerUserId?, expiresInDays? }`
**Output:** `{ approvalTokenId, expiresAt, scopeFingerprint }`
**Delegates to:** `orchestrator.ts: requestOrchestratedApproval` → `approval.ts: requestPlanApproval`
**Permissions:** Session + password user; any authenticated user
**Confirmation:** None (human approval happens via decide endpoint)
**Error states:** 400 plan_not_proposed/plan_has_no_program/plan_scope_invalid, 404 plan_not_found/program_not_found/asset_group_not_found/asset_group_program_mismatch

#### getNextAction
**Input:** `{ companyId, programId, planId }`
**Output:** `NextAction`
**Delegates to:** `orchestrator.ts: calculateNextAction`
**Permissions:** Session required
**Confirmation:** None
**Error states:** 401, 404 program_not_found/plan_not_found

#### recalculateNextAction
**Input:** `{ companyId, programId, planId }`
**Output:** `NextAction`
**Delegates to:** `orchestrator.ts: recalculateNextAction`
**Permissions:** Session required
**Confirmation:** None (triggered by new evidence)
**Error states:** 401, 404

#### updatePlanStatus
**Input:** `{ companyId, planId, status: "proposed" }` (only "proposed" allowed via this path; approved/rejected/executed go through approval/execution flows)
**Output:** `{ ok: true, status }`
**Delegates to:** `planner.ts: updatePlanStatus`
**Permissions:** Session + password user
**Confirmation:** Reopening to "proposed" invalidates prior approval — human re-approval required before execution
**Error states:** 400 invalid_status (direct approved/rejected/executed blocked), 404 plan_not_found

### 5.2 Scope & Eligibility Actions

#### validateAssetsForAssessment
**Input:** `{ programId, companyId, assets: Array<{ target, type? }> }`
**Output:** `{ eligible: AssetValidationResult[], rejected: AssetValidationResult[], allEligible: boolean }`
**Delegates to:** `program.ts: validateProgramScope`
**Permissions:** Session required
**Confirmation:** None
**Error states:** 401, 404 program_not_found

#### checkAssetEligibility
**Input:** `{ programId, companyId, target }`
**Output:** `{ eligible: boolean, classification, reason? }`
**Delegates to:** `program.ts: isAssetEligible`, `isAssetRestricted`, `getAssetRestriction`
**Permissions:** Session required
**Confirmation:** None
**Error states:** 401, 404 program_not_found

#### getProgramScope
**Input:** `{ programId, companyId }`
**Output:** `ScopeClassification { eligible[], excluded[], restricted[], unresolved[] }`
**Delegates to:** `program.ts: getProgram` + `getProgramScope`
**Permissions:** Session required
**Confirmation:** None
**Error states:** 401, 404 program_not_found

#### listPrograms
**Input:** `{ companyId }`
**Output:** `ProgramProfile[]`
**Delegates to:** `program.ts: listPrograms`
**Permissions:** Session required; company-scoped
**Confirmation:** None
**Error states:** 401

### 5.3 Orchestration Actions

#### createOrchestratedPlan
**Input:** `{ companyId, programId, groupId, createdById, objective? }`
**Output:** `OrchestratedPlan { programId, planId, assetTypeAnalysis, playbookSelections, recommendations, capabilityGaps, missingPrerequisites, previousResults, nextAction }`
**Delegates to:** `orchestrator.ts: createOrchestratedPlan`
**Permissions:** Session required
**Confirmation:** Program scope validation enforced internally; plan created as "proposed" — human approval required before execution
**Error states:** 401, 404 program_not_found/asset_group_not_found, 400 scope_ineligible

#### executeOrchestratedPlan
**Input:** `{ planId, companyId }`
**Output:** `{ approved: true, scopeFingerprint, approvedBy, approvedAt }`
**Delegates to:** `orchestrator.ts: executeOrchestratedPlan` → `approval.ts: assertPlanExecutionAllowed`
**Permissions:** Session required
**Confirmation:** Asserts plan execution allowed — throws if not approved; this IS the enforcement boundary
**Error states:** 401, 403 execution_not_approved (thrown by assertPlanExecutionAllowed), 404 plan_not_found

#### markOrchestratedPlanExecuted
**Input:** `{ planId, companyId }`
**Output:** `{ ok: true }`
**Delegates to:** `orchestrator.ts: markOrchestratedPlanExecuted`
**Permissions:** Session required
**Confirmation:** Execution must already be approved (asserted internally via markPlanExecuted)
**Error states:** 401, 403 execution_not_approved, 404 plan_not_found

#### revokeOrchestratedApproval
**Input:** `{ planId, companyId }`
**Output:** `{ ok: true }`
**Delegates to:** `orchestrator.ts: revokeOrchestratedApproval`
**Permissions:** Session required; admin-level operation
**Confirmation:** Revocation invalidates approval — plan returns to "proposed" status
**Error states:** 401, 403, 404 plan_not_found

### 5.4 Synthetic Execution Actions

#### startSyntheticExecution
**Input:** `{ playbookId, requestedByUserId, fixtures? }`
**Output:** `{ executionId, status: "accepted"|"rejected"|"blocked", reason? }`
**Delegates to:** `synthetic/execution.ts: executeSyntheticPlaybook`
**Permissions:** Session required; user must exist
**Confirmation:** Kill switch checked — if frozen, returns "blocked"
**Error states:** 401, rejected: playbook_not_found/user_not_found, blocked: kill_switch_active

#### executeSyntheticStage
**Input:** `{ executionId, stageIndex, executedByUserId }`
**Output:** `{ stageId, status: "completed"|"failed"|"skipped", evidence[], error? }`
**Delegates to:** `synthetic/execution.ts: executeSyntheticStage`
**Permissions:** Session required
**Confirmation:** Kill switch checked during execution — fail closed
**Error states:** 401, 404 execution_not_found/invalid_stage_index, failed: execution_error

#### cancelSyntheticExecution
**Input:** `{ executionId, cancelledByUserId }`
**Output:** `{ executionId, status: "cancelled", cleanupCompleted: boolean }`
**Delegates to:** `synthetic/execution.ts: cancelSyntheticExecution`
**Permissions:** Session required; `isAuthorizedForKillSwitch` (admin only)
**Confirmation:** Emergency stop — freezes kill switch after cancellation
**Error states:** 401, 403 not_authorized_to_cancel, 404 execution_not_found

#### finalizeSyntheticExecution
**Input:** `{ executionId, finalizedByUserId }`
**Output:** `{ executionId, status, overallOutcome, cleanupCompleted }`
**Delegates to:** `synthetic/execution.ts: finalizeSyntheticExecution`
**Permissions:** Session required
**Confirmation:** Kill switch checked — fail closed
**Error states:** 401, 404 execution_not_found

#### getSyntheticExecutionResult
**Input:** `{ executionId }`
**Output:** `SyntheticExecutionResult | null`
**Delegates to:** `synthetic/execution.ts: getSyntheticExecutionResult`
**Permissions:** Session required
**Confirmation:** None
**Error states:** 401, returns null if not found

#### getSyntheticAuthorization
**Input:** `{ userId }`
**Output:** `SyntheticAuthorization { userId, role, canStart, canStop, reason? }`
**Delegates to:** `synthetic/execution.ts: getSyntheticAuthorization`
**Permissions:** Session required
**Confirmation:** None
**Error states:** 401

### 5.5 Evidence & Report Actions

#### getSyntheticEvidence
**Input:** `{ executionId }`
**Output:** `SyntheticEvidenceRecord[]`
**Delegates to:** `synthetic/evidence.ts: getSyntheticEvidenceByExecution`
**Permissions:** Session required
**Confirmation:** None
**Error states:** 401

#### generateSyntheticReport
**Input:** `{ executionId }`
**Output:** `SyntheticReport`
**Delegates to:** `synthetic/report.ts: generateSyntheticReport`
**Permissions:** Session required
**Confirmation:** None
**Error states:** 401, 404 execution_not_found

#### listReportDocuments
**Input:** None
**Output:** `ReportDocument[]`
**Delegates to:** `GET /api/mss/agent/report-documents` route
**Permissions:** Session required
**Confirmation:** None
**Error states:** 401

### 5.6 Memory Actions

#### recordAssetObservation
**Input:** `{ companyId, key, label, summary, confidence, source? }`
**Output:** Memory node record
**Delegates to:** `memory.ts: recordAssetObservation`
**Permissions:** Session required; company-scoped
**Confirmation:** None
**Error states:** 401

#### recordAssessmentHypothesis
**Input:** `{ companyId, key, label, summary, confidence, source? }`
**Output:** Memory node record
**Delegates to:** `memory.ts: recordAssessmentHypothesis`
**Permissions:** Session required; company-scoped
**Confirmation:** None
**Error states:** 401

#### recordHumanApprovedLesson
**Input:** `{ companyId, key, label, summary, source? }`
**Output:** Memory node record (human-reviewed, authority: "human")
**Delegates to:** `memory.ts: recordHumanApprovedLesson`
**Permissions:** Session required; human confirmation required
**Confirmation:** Human approval required before recording
**Error states:** 401

#### linkAssessmentMemory
**Input:** `{ companyId, fromKey, toKey, type, confidence?, evidence? }`
**Output:** Memory edge record
**Delegates to:** `memory.ts: linkAssessmentMemory`
**Permissions:** Session required; company-scoped
**Confirmation:** None
**Error states:** 401, 400 fromKey_or_toKey_not_found

#### getAssessmentMemory
**Input:** `{ companyId, type?, limit? }`
**Output:** Memory node list
**Delegates to:** `memory.ts: getAssessmentMemory`
**Permissions:** Session required; company-scoped
**Confirmation:** None
**Error states:** 401

### 5.7 Workflow Actions

#### createWorkflow
**Input:** `{ name, description, companyId?, triggerCron?, steps? }`
**Output:** `Workflow`
**Delegates to:** `POST /api/mss/workflows` route
**Permissions:** Session required; any authenticated user (company-scoped for non-admin)
**Confirmation:** None
**Error states:** 401

#### updateWorkflow
**Input:** `{ workflowId, name?, description?, agent_prompt?, status? }`
**Output:** Updated `Workflow`
**Delegates to:** `POST /api/mss/workflows/[id]` route
**Permissions:** Session required; company-scoped
**Confirmation:** For `assessment_plan_*` workflows, agent_prompt updates validate program scope (Phase 5G-2A.2)
**Error states:** 400 invalid_agent_prompt/plan_has_no_program/asset_group_program_mismatch/plan_scope_invalid, 403, 404

#### deleteWorkflow
**Input:** `{ workflowId }`
**Output:** `{ ok: true }`
**Delegates to:** `DELETE /api/mss/workflows/[id]` route
**Permissions:** Session required; company-scoped
**Confirmation:** Cascades to triggers, steps, runs
**Error states:** 401, 403, 404

#### runWorkflow
**Input:** `{ workflowId }`
**Output:** Run initiation result
**Delegates to:** `POST /api/mss/workflows/[id]/run` route
**Permissions:** Session required
**Confirmation:** None
**Error states:** 401, 404

#### skipRun
**Input:** Skip data
**Output:** Skip result
**Delegates to:** `POST /api/mss/workflows/runs/skip` route
**Permissions:** Session required
**Confirmation:** None
**Error states:** 401

### 5.8 Admin Actions

#### freezeKillSwitch
**Input:** `{ adminUserId, reason }`
**Output:** `{ id, frozen: true, reason, frozenBy, frozenAt, updatedAt }`
**Delegates to:** `synthetic/kill-switch.ts: freezeKillSwitch`
**Permissions:** Admin only (`requireAdmin`)
**Confirmation:** Emergency stop — blocks all synthetic execution
**Error states:** 401, 403 admin_required

#### clearKillSwitch
**Input:** `{ adminUserId }`
**Output:** `{ id, frozen: false, reason, updatedAt }`
**Delegates to:** `synthetic/kill-switch.ts: clearKillSwitch`
**Permissions:** Admin only (`requireAdmin`)
**Confirmation:** Explicit administrator action — audited
**Error states:** 401, 403 admin_required

#### getKillSwitchState
**Input:** None
**Output:** `KillSwitchState`
**Delegates to:** `synthetic/kill-switch.ts: getKillSwitchState`
**Permissions:** Session required
**Confirmation:** None
**Error states:** 401

#### invalidatePlanApproval
**Input:** `{ planId, companyId }`
**Output:** `{ ok: true }`
**Delegates to:** `approval.ts: invalidatePlanApproval`
**Permissions:** Admin-level operation
**Confirmation:** Invalidates approval — plan returns to "proposed"; re-approval required
**Error states:** 401, 403

#### getPendingApprovals
**Input:** `{ companyId }`
**Output:** `Array<{ approvalTokenId, planId, planName, planStatus, requestingUserId, createdAt, expiresAt, scopeFingerprint, assetGroupId }>`
**Delegates to:** `approval.ts: getPendingApprovals`
**Permissions:** Session required; company-scoped
**Confirmation:** None
**Error states:** 401

### 5.9 Confirmation Actions

#### askUser
**Input:** `{ sessionId, prompt }`
**Output:** User response
**Delegates to:** `POST /api/mss/ask-user` route
**Permissions:** Session required
**Confirmation:** Human confirmation required — this IS the confirmation mechanism
**Error states:** 401

#### approveDestructiveCommand
**Input:** `{ sessionId, command }`
**Output:** `{ ok: true, approved: boolean, command }`
**Delegates to:** `POST /api/mss/agent` route
**Permissions:** Session required
**Confirmation:** Human approval required for destructive commands
**Error states:** 401, 400 sessionId_or_command_required

---

## 6. Confirmation & Audit Flow

### Confirmation Levels

| Level | Actions | Mechanism |
|-------|---------|-----------|
| None | Read-only actions (list, get, check) | No confirmation |
| Implicit | Actions with built-in enforcement (scope validation, approval assertion) | Enforcement boundary serves as confirmation |
| Human | Destructive/approval-gated actions (recordHumanApprovedLesson, askUser, approveDestructiveCommand, revokeOrchestratedApproval, freeze/clear kill switch) | Explicit human confirmation via ask-user endpoint |

### Audit Trail

Every agent action is audited via one of two mechanisms:

1. **Agent actions** (`recordAssessmentMemory` with `authority: "agent"`) — for actions initiated by the MSS Agent
2. **Human-confirmed actions** (`recordHumanApprovedLesson` with `authority: "human"`) — for actions requiring explicit human approval

Audit record fields: `key`, `label`, `type`, `summary`, `confidence`, `authority`, `source`, `companyId`, `createdAt`, `updatedAt`.

---

## 7. Error Handling

All agent actions follow a consistent error pattern:

```typescript
interface AgentActionError {
  code: string;
  message: string;
  statusCode: number;
  retryable: boolean;
}
```

Error categories:
- **401 Unauthenticated** — session missing or invalid
- **403 Forbidden** — password required, admin required, or not authorized for action
- **404 Not Found** — program, plan, workflow, execution, or asset not found
- **400 Bad Request** — invalid input, scope ineligible, plan not in correct status
- **500 Internal Error** — service-level failure

All errors are thrown (not returned) so callers cannot silently ignore enforcement failures.

---

## 8. Integration with Existing Services

`agent-actions.ts` imports from existing services:

```
lib/assessment/agent-actions.ts
├── imports from ./program      (getProgram, getProgramScope, isAssetEligible, validateProgramScope, computeProgramScopeFingerprint)
├── imports from ./approval     (requestPlanApproval, verifyPlanApproval, assertPlanExecutionAllowed, invalidatePlanApproval, getPendingApprovals)
├── imports from ./orchestrator (createOrchestratedPlan, executeOrchestratedPlan, markOrchestratedPlanExecuted, revokeOrchestratedApproval, calculateNextAction, recalculateNextAction)
├── imports from ./planner      (createAssessmentPlan, getAssessmentPlan, listAssessmentPlans, saveAssessmentPlan, updatePlanStatus, markPlanExecuted)
├── imports from ./memory       (recordAssessmentMemory, linkAssessmentMemory, getAssessmentMemory, recordHumanApprovedLesson, recordAssessmentHypothesis, recordAssetObservation)
├── imports from ./playbooks    (listPlaybooks, getPlaybook)
├── imports from ./synthetic/*  (executeSyntheticPlaybook, executeSyntheticStage, cancelSyntheticExecution, finalizeSyntheticExecution, getSyntheticExecutionResult, getSyntheticAuthorization, recordSyntheticEvidence, generateSyntheticReport, freezeKillSwitch, clearKillSwitch, isAuthorizedForKillSwitch, getKillSwitchState)
├── imports from ../auth        (getSession, requirePasswordUser, requireAdmin)
└── imports from @/lib/db       (db)
```

Dynamic imports are used where circular dependency risk exists (following the pattern already established in `planner.ts` and `approval.ts`).

---

## 9. Frontend Contract Implications

The frontend agent should expect:

1. **All actions require authentication** — `getSession()` + `requirePasswordUser(session)` pattern
2. **Company-scoped responses** — non-admin users see only their company's data
3. **Standard error format** — `{ "error": "<code_or_message>" }` with standard HTTP statuses
4. **No new API routes needed initially** — agent-actions.ts is a service-layer module; API routes already exist under `/api/mss/` for most actions
5. **Synthetic results labelled** — `syntheticLabel: true` on all synthetic execution/evidence/report objects
6. **Human confirmation pattern** — destructive actions use the existing `POST /api/mss/ask-user` and `POST /api/mss/agent` (destructive command approval) endpoints

If the frontend needs a new API route that wraps an agent action, request it via the backend engineer (additive change only).


---

## 10. Risks & Mitigations

| Risk | Mitigation |
|------|------------|
| Circular imports between agent-actions.ts and existing services | Use dynamic `import()` for cross-module references (pattern already used in planner.ts/approval.ts) |
| Accidental weakening of enforcement | agent-actions.ts never calls enforcement-bypass functions; all scope/approval/kill-switch checks delegated to existing services |
| No Prisma schema changes needed | Architecture uses existing models only; flag as blocker if a new model is required |
| Frontend inventing actions not in architecture | Frontend agent must request new actions; do not invent undocumented capabilities |

---

## 11. Acceptance Criteria

- [ ] `task/MSS_AGENT_ACTION_ARCHITECTURE.md` exists with complete action signatures for all 9 capability categories
- [ ] Each action documents: input type, output type, existing service delegation, required permissions/tier, confirmation requirement, error states
- [ ] Confirmation/audit flow documented (agent vs human authority, memory-based audit trail)
- [ ] All protected boundaries preserved (scope enforcement, approval enforcement, kill-switch, auth, role gating)
- [ ] No Prisma schema changes required
- [ ] `npx tsc --noEmit` passes clean (no new type errors — markdown only)
- [ ] STOP after completion and await operator authorization for Part A3

---

## 12. Actual Results (to be filled in after execution)

_Pending — will update after creating the architecture document and running tsc._

---

## 13. Blockers

None anticipated.

---

## 14. Next Part

Part A3 — Agent action implementation (`lib/assessment/agent-actions.ts`) (after operator authorization).


