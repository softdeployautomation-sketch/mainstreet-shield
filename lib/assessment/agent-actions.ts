// ---------------------------------------------------------------------------
// MSS Agent Action Layer (Phase A — Part A3)
// Coordination layer between MSS Agent (frontend chat) and existing services.
// Thin orchestration: delegates all business logic; no new Prisma models;
// no modifications to Phase 5G files.
// ---------------------------------------------------------------------------

import { db } from "@/lib/db";
import { getSession, requirePasswordUser, requireAdmin } from "../auth";

// Dynamic imports for services (avoid circular dependencies, following the
// pattern already established in planner.ts and approval.ts).
async function programModule() {
  return import("./program");
}
async function approvalModule() {
  return import("./approval");
}
async function orchestratorModule() {
  return import("./orchestrator");
}
async function plannerModule() {
  return import("./planner");
}
async function memoryModule() {
  return import("./memory");
}
async function playbooksModule() {
  return import("./playbooks");
}
async function synthExecModule() {
  return import("./synthetic/execution");
}
async function synthKillModule() {
  return import("./synthetic/kill-switch");
}
async function synthEvidenceModule() {
  return import("./synthetic/evidence");
}
async function synthReportModule() {
  return import("./synthetic/report");
}

// ---------------------------------------------------------------------------
// Error types
// ---------------------------------------------------------------------------

export interface AgentActionError {
  code: string;
  message: string;
  statusCode: number;
  retryable: boolean;
}

export class AgentActionErrorClass extends Error implements AgentActionError {
  code: string;
  statusCode: number;
  retryable: boolean;

  constructor(code: string, message: string, statusCode: number, retryable = false) {
    super(message);
    this.name = "AgentActionError";
    this.code = code;
    this.statusCode = statusCode;
    this.retryable = retryable;
  }
}

function throwAgentError(code: string, message: string, statusCode: number, retryable = false): never {
  throw new AgentActionErrorClass(code, message, statusCode, retryable);
}

// ---------------------------------------------------------------------------
// Session & permission helpers
// ---------------------------------------------------------------------------

async function requireAuthenticatedSession(): Promise<{ userId: string; email: string; role: string; tier: string }> {
  const session = await getSession();
  if (!session) {
    throwAgentError("unauthenticated", "Session required", 401);
  }
  return session;
}

async function requireCompanyUser(): Promise<{
  userId: string;
  email: string;
  role: string;
  tier: string;
  companyId: string;
  userRole: string;
}> {
  const session = await requireAuthenticatedSession();
  const { user, needPassword } = await requirePasswordUser(session);
  if (!user || needPassword) {
    throwAgentError("password_required", "Password user required", 403);
  }
  const company = await db.company.findUnique({ where: { userId: session.userId } });
  if (!company) {
    throwAgentError("no_company", "User has no company", 403);
  }
  return { ...session, companyId: company.id, userRole: user.role };
}

function requireCompanyScope(companyId: string, actorCompanyId: string, role: string): void {
  if (role === "admin") return;
  if (companyId !== actorCompanyId) {
    throwAgentError("forbidden", "Company-scoped access denied", 403);
  }
}

async function requireAdminSession(): Promise<{
  userId: string;
  email: string;
  role: string;
  tier: string;
}> {
  const session = await requireAuthenticatedSession();
  await requireAdmin(session);
  return session;
}

// ---------------------------------------------------------------------------
// Audit helpers
// ---------------------------------------------------------------------------

async function recordAgentAction(
  companyId: string,
  key: string,
  label: string,
  summary: string,
  confidence: number,
  source?: string
) {
  const { recordAssessmentMemory } = await memoryModule();
  return recordAssessmentMemory(companyId, {
    key,
    label,
    type: "asset_specific_observation",
    summary,
    confidence,
    source,
    humanReviewed: false,
  });
}

async function recordHumanAction(
  companyId: string,
  key: string,
  label: string,
  summary: string,
  source?: string
) {
  const { recordHumanApprovedLesson } = await memoryModule();
  return recordHumanApprovedLesson(companyId, key, label, summary, source);
}

// ---------------------------------------------------------------------------
// Confirmation requirements
// ---------------------------------------------------------------------------

export type ConfirmationRequirement = "none" | "human" | "admin";

export interface ActionConfirmationMeta {
  requirement: ConfirmationRequirement;
  prompt: string;
  actionName: string;
}

async function requireConfirmation(
  sessionId: string,
  prompt: string,
  actionName: string
): Promise<{ confirmed: boolean; response: unknown }> {
  const { userId: actorUserId } = await requireAuthenticatedSession();

  const response = await fetch(
    `${process.env.NEXTAUTH_URL || "http://localhost:3000"}/api/mss/ask-user`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, prompt }),
    }
  );

  if (!response.ok) {
    const errorBody = await response.json().catch(() => ({}));
    throwAgentError(
      "confirmation_failed",
      errorBody.error || `Confirmation request failed with status ${response.status}`,
      response.status
    );
  }

  const result = await response.json();
  if (!result.confirmed) {
    throwAgentError(
      "confirmation_rejected",
      `Human confirmation rejected for action: ${actionName}`,
      403
    );
  }

  await recordHumanAction(
    "global",
    `confirmation_${actionName}_${Date.now()}`,
    `Human confirmation: ${actionName}`,
    `Action "${actionName}" confirmed by user ${actorUserId}`,
    "admin"
  );

  return { confirmed: true, response: result };
}

// ---------------------------------------------------------------------------
// Audit trail queries
// ---------------------------------------------------------------------------

export interface AuditTrailOptions {
  companyId: string;
  type?: string;
  authority?: "agent" | "human";
  limit?: number;
}

export interface AuditTrailEntry {
  id: string;
  key: string;
  label: string;
  type: string;
  summary: string | null;
  confidence: number | null;
  source: string | null;
  authority: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export async function getAuditTrail(
  options: AuditTrailOptions
): Promise<AuditTrailEntry[]> {
  const { companyId: actorCompanyId, role } = await requireCompanyUser();
  requireCompanyScope(options.companyId, actorCompanyId, role);

  const { getAssessmentMemory } = await memoryModule();
  const nodes = await getAssessmentMemory(options.companyId, {
    type: options.type as any,
    limit: options.limit,
  });

  return nodes.map((n) => ({
    id: n.id,
    key: n.key,
    label: n.label,
    type: n.type,
    summary: n.summary ?? null,
    confidence: n.confidence ?? null,
    source: n.source ?? null,
    authority: n.authority ?? null,
    createdAt: n.createdAt,
    updatedAt: n.updatedAt,
  }));
}

export interface ConfirmationHistoryEntry {
  id: string;
  key: string;
  label: string;
  summary: string | null;
  authority: string | null;
  createdAt: Date;
}

export async function getConfirmationHistory(
  companyId: string
): Promise<ConfirmationHistoryEntry[]> {
  const { companyId: actorCompanyId, role } = await requireCompanyUser();
  requireCompanyScope(companyId, actorCompanyId, role);

  const { getAssessmentMemory } = await memoryModule();
  const nodes = await getAssessmentMemory(companyId, {
    type: "human_approved_lesson",
    limit: 100,
  });

  return nodes.map((n) => ({
    id: n.id,
    key: n.key,
    label: n.label,
    summary: n.summary ?? null,
    authority: n.authority ?? null,
    createdAt: n.createdAt,
  }));
}

// ---------------------------------------------------------------------------
// 5.1 Assessment Plan Actions
// ---------------------------------------------------------------------------

export interface CreateAssessmentPlanInput {
  companyId: string;
  groupId: string;
  objective?: string;
  programId?: string;
  createdById?: string;
}

export interface CreateAssessmentPlanOutput {
  planId: string;
  plan: Awaited<ReturnType<typeof plannerModule>> extends { createAssessmentPlan: (i: any) => Promise<infer T> } ? T : never;
}

export async function createAssessmentPlan(input: CreateAssessmentPlanInput) {
  const { userId: actorUserId, companyId: actorCompanyId, role } = await requireCompanyUser();
  requireCompanyScope(input.companyId, actorCompanyId, role);

  const { createAssessmentPlan: createPlan } = await plannerModule();
  const plan = await createPlan({
    companyId: input.companyId,
    groupId: input.groupId,
    objective: input.objective,
    programId: input.programId,
  });

  await recordAgentAction(
    input.companyId,
    `plan_${plan.planId}_created`,
    `Assessment plan created: ${plan.assetGroupName}`,
    `Created plan ${plan.planId} for asset group ${plan.assetGroupName}`,
    1.0,
    "agent"
  );

  return { planId: plan.planId, plan };
}

export interface RequestPlanApprovalInput {
  planId: string;
  companyId: string;
  requestingUserId: string;
  reviewerUserId?: string;
  expiresInDays?: number;
}

export interface RequestPlanApprovalOutput {
  approvalTokenId: string;
  expiresAt: Date;
  scopeFingerprint: string;
}

export async function requestPlanApproval(input: RequestPlanApprovalInput) {
  const { companyId: actorCompanyId, role } = await requireCompanyUser();
  requireCompanyScope(input.companyId, actorCompanyId, role);

  const { requestOrchestratedApproval } = await orchestratorModule();
  const result = await requestOrchestratedApproval(
    input.planId,
    input.companyId,
    input.planId, // programId not stored on plan; use planId as placeholder per architecture
    input.requestingUserId
  );

  await recordAgentAction(
    input.companyId,
    `plan_${input.planId}_approval_requested`,
    `Approval requested for plan ${input.planId}`,
    `Plan ${input.planId} sent for human approval`,
    1.0,
    "agent"
  );

  return {
    approvalTokenId: result.approvalTokenId,
    expiresAt: result.expiresAt,
    scopeFingerprint: result.scopeFingerprint,
  };
}

export interface GetNextActionInput {
  companyId: string;
  programId: string;
  planId: string;
}

export async function getNextAction(input: GetNextActionInput) {
  const { companyId: actorCompanyId, role } = await requireCompanyUser();
  requireCompanyScope(input.companyId, actorCompanyId, role);

  const { calculateNextAction } = await orchestratorModule();
  const { getProgram } = await programModule();
  const program = await getProgram(input.programId, input.companyId);
  if (!program) {
    throwAgentError("program_not_found", `Program not found: ${input.programId}`, 404);
  }
  const { getProgramScope } = await programModule();
  const scope = getProgramScope(program);
  const plan = await (await plannerModule()).getAssessmentPlan(input.companyId, input.planId);
  if (!plan) {
    throwAgentError("plan_not_found", `Plan not found: ${input.planId}`, 404);
  }

  return calculateNextAction(
    input.companyId,
    input.programId,
    input.planId,
    [],
    scope
  );
}

export interface RecalculateNextActionInput {
  companyId: string;
  programId: string;
  planId: string;
}

export async function recalculateNextAction(input: RecalculateNextActionInput) {
  const { companyId: actorCompanyId, role } = await requireCompanyUser();
  requireCompanyScope(input.companyId, actorCompanyId, role);

  const { recalculateNextAction: recalc } = await orchestratorModule();
  return recalc(input.companyId, input.programId, input.planId);
}

export interface UpdatePlanStatusInput {
  companyId: string;
  planId: string;
  status: "proposed";
}

export async function updatePlanStatus(input: UpdatePlanStatusInput) {
  const { companyId: actorCompanyId, role } = await requireCompanyUser();
  requireCompanyScope(input.companyId, actorCompanyId, role);

  const { updatePlanStatus: updateStatus } = await plannerModule();
  await updateStatus(input.companyId, input.planId, input.status);

  await recordAgentAction(
    input.companyId,
    `plan_${input.planId}_status_${input.status}`,
    `Plan status updated to ${input.status}`,
    `Plan ${input.planId} set to ${input.status}`,
    1.0,
    "agent"
  );

  return { ok: true, status: input.status };
}

// ---------------------------------------------------------------------------
// 5.2 Scope & Eligibility Actions
// ---------------------------------------------------------------------------

export interface ValidateAssetsForAssessmentInput {
  programId: string;
  companyId: string;
  assets: Array<{ target: string; type?: string | null }>;
}

export interface ValidateAssetsForAssessmentOutput {
  eligible: Array<{ target: string; type: string | null; eligible: boolean; reason: string | null; classification: string }>;
  rejected: Array<{ target: string; type: string | null; eligible: boolean; reason: string | null; classification: string }>;
  allEligible: boolean;
}

export async function validateAssetsForAssessment(input: ValidateAssetsForAssessmentInput) {
  const { companyId: actorCompanyId, role } = await requireCompanyUser();
  requireCompanyScope(input.companyId, actorCompanyId, role);

  const { getProgram } = await programModule();
  const program = await getProgram(input.programId, input.companyId);
  if (!program) {
    throwAgentError("program_not_found", `Program not found: ${input.programId}`, 404);
  }

  const { validateProgramScope } = await programModule();
  const result = validateProgramScope(program, input.assets);

  return {
    eligible: result.eligible,
    rejected: result.rejected,
    allEligible: result.allEligible,
  };
}

export interface CheckAssetEligibilityInput {
  programId: string;
  companyId: string;
  target: string;
}

export interface CheckAssetEligibilityOutput {
  eligible: boolean;
  classification: string;
  reason?: string;
}

export async function checkAssetEligibility(input: CheckAssetEligibilityInput) {
  const { companyId: actorCompanyId, role } = await requireCompanyUser();
  requireCompanyScope(input.companyId, actorCompanyId, role);

  const { getProgram, isAssetEligible, isAssetRestricted, getAssetRestriction } = await programModule();
  const program = await getProgram(input.programId, input.companyId);
  if (!program) {
    throwAgentError("program_not_found", `Program not found: ${input.programId}`, 404);
  }

  const eligible = isAssetEligible(program, input.target);
  const restricted = isAssetRestricted(program, input.target);
  const restriction = restricted ? getAssetRestriction(program, input.target) : null;

  return {
    eligible,
    classification: restricted ? "restricted" : eligible ? "eligible" : "not_eligible",
    reason: restriction?.reason,
  };
}

export interface GetProgramScopeInput {
  programId: string;
  companyId: string;
}

export async function getProgramScope(input: GetProgramScopeInput) {
  const { companyId: actorCompanyId, role } = await requireCompanyUser();
  requireCompanyScope(input.companyId, actorCompanyId, role);

  const { getProgram, getProgramScope } = await programModule();
  const program = await getProgram(input.programId, input.companyId);
  if (!program) {
    throwAgentError("program_not_found", `Program not found: ${input.programId}`, 404);
  }

  return getProgramScope(program);
}

export interface ListProgramsInput {
  companyId: string;
}

export async function listPrograms(input: ListProgramsInput) {
  const { companyId: actorCompanyId, role } = await requireCompanyUser();
  requireCompanyScope(input.companyId, actorCompanyId, role);

  const { listPrograms: list } = await programModule();
  return list(input.companyId);
}

// ---------------------------------------------------------------------------
// 5.3 Orchestration Actions
// ---------------------------------------------------------------------------

export interface CreateOrchestratedPlanInput {
  companyId: string;
  programId: string;
  groupId: string;
  createdById: string;
  objective?: string;
}

export async function createOrchestratedPlan(input: CreateOrchestratedPlanInput) {
  const { companyId: actorCompanyId, role } = await requireCompanyUser();
  requireCompanyScope(input.companyId, actorCompanyId, role);

  const { createOrchestratedPlan: createOrchestrated } = await orchestratorModule();
  const result = await createOrchestrated(
    input.companyId,
    input.programId,
    input.groupId,
    input.createdById,
    input.objective
  );

  await recordAgentAction(
    input.companyId,
    `orchestrated_plan_${result.planId}_created`,
    `Orchestrated plan created: ${result.planId}`,
    `Orchestrated assessment plan for program ${input.programId}, group ${input.groupId}`,
    1.0,
    "agent"
  );

  return result;
}

export interface ExecuteOrchestratedPlanInput {
  planId: string;
  companyId: string;
}

export interface ExecuteOrchestratedPlanOutput {
  approved: true;
  scopeFingerprint: string;
  approvedBy: string;
  approvedAt: string;
}

export async function executeOrchestratedPlan(input: ExecuteOrchestratedPlanInput) {
  const { companyId: actorCompanyId, role } = await requireCompanyUser();
  requireCompanyScope(input.companyId, actorCompanyId, role);

  // This is the enforcement boundary — assertPlanExecutionAllowed throws if
  // the plan is not approved. Cannot be bypassed.
  const { executeOrchestratedPlan: execute } = await orchestratorModule();
  const result = await execute(input.planId, input.companyId);

  await recordAgentAction(
    input.companyId,
    `orchestrated_plan_${input.planId}_executed`,
    `Orchestrated plan executed: ${input.planId}`,
    `Plan ${input.planId} approved and execution authorized`,
    1.0,
    "agent"
  );

  return result;
}

export interface MarkOrchestratedPlanExecutedInput {
  planId: string;
  companyId: string;
}

export async function markOrchestratedPlanExecuted(input: MarkOrchestratedPlanExecutedInput) {
  const { companyId: actorCompanyId, role } = await requireCompanyUser();
  requireCompanyScope(input.companyId, actorCompanyId, role);

  const { markOrchestratedPlanExecuted: markExecuted } = await orchestratorModule();
  await markExecuted(input.planId, input.companyId);

  await recordAgentAction(
    input.companyId,
    `orchestrated_plan_${input.planId}_marked_executed`,
    `Orchestrated plan marked executed: ${input.planId}`,
    `Plan ${input.planId} marked as executed`,
    1.0,
    "agent"
  );

  return { ok: true };
}

export interface RevokeOrchestratedApprovalInput {
  planId: string;
  companyId: string;
  sessionId: string;
}

export async function revokeOrchestratedApproval(input: RevokeOrchestratedApprovalInput) {
  const { companyId: actorCompanyId, role } = await requireCompanyUser();
  requireCompanyScope(input.companyId, actorCompanyId, role);

  await requireConfirmation(
    input.sessionId,
    `Revoke approval for plan ${input.planId}? This invalidates the plan's human approval and requires re-approval before execution.`,
    "revokeOrchestratedApproval"
  );

  const { revokeOrchestratedApproval: revoke } = await orchestratorModule();
  await revoke(input.planId, input.companyId);

  await recordHumanAction(
    input.companyId,
    `orchestrated_plan_${input.planId}_approval_revoked`,
    `Approval revoked for plan ${input.planId}`,
    `Plan ${input.planId} approval revoked by human confirmation`,
    "admin"
  );

  return { ok: true };
}

// ---------------------------------------------------------------------------
// 5.4 Synthetic Execution Actions
// ---------------------------------------------------------------------------

export interface StartSyntheticExecutionInput {
  playbookId: string;
  requestedByUserId: string;
  fixtures?: Array<{ name: string; type: string; owner: string; data: Record<string, unknown> }>;
}

export interface StartSyntheticExecutionOutput {
  executionId: string;
  status: "accepted" | "rejected" | "blocked";
  reason?: string;
}

export async function startSyntheticExecution(input: StartSyntheticExecutionInput): Promise<StartSyntheticExecutionOutput> {
  const { userId: actorUserId } = await requireAuthenticatedSession();

  const { executeSyntheticPlaybook } = await synthExecModule();
  const result = await executeSyntheticPlaybook({
    playbookId: input.playbookId,
    requestedByUserId: input.requestedByUserId,
    fixtures: input.fixtures,
  });

  if (result.status === "blocked") {
    await recordAgentAction(
      "global",
      `synthetic_execution_${input.playbookId}_blocked`,
      `Synthetic execution blocked: ${input.playbookId}`,
      `Execution for playbook ${input.playbookId} blocked by kill switch`,
      1.0,
      "agent"
    );
  } else if (result.status === "accepted") {
    await recordAgentAction(
      "global",
      `synthetic_execution_${result.executionId}_started`,
      `Synthetic execution started: ${result.executionId}`,
      `Playbook ${input.playbookId} execution accepted`,
      1.0,
      "agent"
    );
  }

  return result;
}

export interface ExecuteSyntheticStageInput {
  executionId: string;
  stageIndex: number;
  executedByUserId: string;
}

export interface ExecuteSyntheticStageOutput {
  stageId: string;
  status: "completed" | "failed" | "skipped";
  evidence: Array<{ evidenceId: string; executionId: string; playbookId: string; playbookVersion: string; fixtureId: string; testCaseId: string; expectedResult: string; actualResult: string; pass: boolean; timestamp: Date; logs: string[]; validationExplanation: string; synthetic: boolean }>;
  error?: string;
}

export async function executeSyntheticStage(input: ExecuteSyntheticStageInput): Promise<ExecuteSyntheticStageOutput> {
  const { userId: actorUserId } = await requireAuthenticatedSession();

  const { executeSyntheticStage } = await synthExecModule();
  const result = await executeSyntheticStage({
    executionId: input.executionId,
    stageIndex: input.stageIndex,
    executedByUserId: input.executedByUserId,
  });

  const evidence = result.evidence.map((e) => ({
    evidenceId: e.evidenceId,
    executionId: e.executionId,
    playbookId: e.playbookId,
    playbookVersion: e.playbookVersion,
    fixtureId: e.fixtureId,
    testCaseId: e.testCaseId,
    expectedResult: e.expectedResult,
    actualResult: e.actualResult,
    pass: e.pass,
    timestamp: e.timestamp,
    logs: e.logs,
    validationExplanation: e.validationExplanation,
    synthetic: e.synthetic,
  }));

  return {
    stageId: result.stageId,
    status: result.status,
    evidence,
    error: result.error,
  };
}

export interface CancelSyntheticExecutionInput {
  executionId: string;
  cancelledByUserId: string;
  sessionId: string;
}

export interface CancelSyntheticExecutionOutput {
  executionId: string;
  status: "cancelled";
  cleanupCompleted: boolean;
}

export async function cancelSyntheticExecution(input: CancelSyntheticExecutionInput): Promise<CancelSyntheticExecutionOutput> {
  const { role } = await requireAuthenticatedSession();

  await requireConfirmation(
    input.sessionId,
    `Cancel synthetic execution ${input.executionId}? This will stop the running playbook and mark results as incomplete.`,
    "cancelSyntheticExecution"
  );

  const { isAuthorizedForKillSwitch } = await synthKillModule();
  const auth = await isAuthorizedForKillSwitch(input.cancelledByUserId);
  if (!auth.authorized) {
    throwAgentError("not_authorized_to_cancel", auth.reason || "Not authorized to cancel synthetic execution", 403);
  }

  const { cancelSyntheticExecution } = await synthExecModule();
  const result = await cancelSyntheticExecution({
    executionId: input.executionId,
    cancelledByUserId: input.cancelledByUserId,
  });

  await recordHumanAction(
    "global",
    `synthetic_execution_${input.executionId}_cancelled`,
    `Synthetic execution cancelled: ${input.executionId}`,
    `Execution ${input.executionId} cancelled by admin ${input.cancelledByUserId}`,
    "admin"
  );

  return result;
}

export interface FinalizeSyntheticExecutionInput {
  executionId: string;
  finalizedByUserId: string;
}

export interface FinalizeSyntheticExecutionOutput {
  executionId: string;
  status: "completed" | "failed" | "incomplete";
  overallOutcome: "pass" | "fail" | "incomplete";
  cleanupCompleted: boolean;
}

export async function finalizeSyntheticExecution(input: FinalizeSyntheticExecutionInput): Promise<FinalizeSyntheticExecutionOutput> {
  const { userId: actorUserId } = await requireAuthenticatedSession();

  const { finalizeSyntheticExecution } = await synthExecModule();
  const result = await finalizeSyntheticExecution({
    executionId: input.executionId,
    finalizedByUserId: input.finalizedByUserId,
  });

  return result;
}

export interface GetSyntheticExecutionResultInput {
  executionId: string;
}

export async function getSyntheticExecutionResult(input: GetSyntheticExecutionResultInput) {
  const { userId: actorUserId } = await requireAuthenticatedSession();

  const { getSyntheticExecutionResult } = await synthExecModule();
  return getSyntheticExecutionResult(input.executionId);
}

export interface GetSyntheticAuthorizationInput {
  userId: string;
}

export interface GetSyntheticAuthorizationOutput {
  userId: string;
  role: string;
  canStart: boolean;
  canStop: boolean;
  reason?: string;
}

export async function getSyntheticAuthorization(input: GetSyntheticAuthorizationInput): Promise<GetSyntheticAuthorizationOutput> {
  const { userId: actorUserId } = await requireAuthenticatedSession();

  const { getSyntheticAuthorization } = await synthExecModule();
  return getSyntheticAuthorization(input.userId);
}

// ---------------------------------------------------------------------------
// 5.5 Evidence & Report Actions
// ---------------------------------------------------------------------------

export interface GetSyntheticEvidenceInput {
  executionId: string;
}

export async function getSyntheticEvidence(input: GetSyntheticEvidenceInput) {
  const { userId: actorUserId } = await requireAuthenticatedSession();

  const { listSyntheticEvidenceForExecution } = await synthEvidenceModule();
  return listSyntheticEvidenceForExecution(input.executionId);
}

export interface GenerateSyntheticReportInput {
  executionId: string;
}

export interface GenerateSyntheticReportOutput {
  reportId: string;
  report: Awaited<ReturnType<typeof synthReportModule>> extends { populateSyntheticReport: (i: string) => Promise<infer T> } ? T : never;
}

export async function generateSyntheticReport(input: GenerateSyntheticReportInput): Promise<GenerateSyntheticReportOutput> {
  const { userId: actorUserId } = await requireAuthenticatedSession();

  const { populateSyntheticReport } = await synthReportModule();
  const report = await populateSyntheticReport(input.executionId);
  if (!report) {
    throwAgentError("execution_not_found", `Execution not found: ${input.executionId}`, 404);
  }

  return { reportId: report.reportId, report };
}

export interface ListReportDocumentsInput {
  companyId?: string;
}

export async function listReportDocuments(input: ListReportDocumentsInput) {
  const { userId: actorUserId, companyId: actorCompanyId, role } = await requireCompanyUser();

  const docs = await db.reportDocument.findMany({
    where: input.companyId
      ? { group: { companyId: input.companyId } }
      : { group: { companyId: actorCompanyId } },
    orderBy: { updatedAt: "desc" },
  });

  if (input.companyId && role !== "admin") {
    requireCompanyScope(input.companyId, actorCompanyId, role);
  }

  return docs;
}

// ---------------------------------------------------------------------------
// 5.6 Memory Actions
// ---------------------------------------------------------------------------

export interface RecordAssetObservationInput {
  companyId: string;
  key: string;
  label: string;
  summary: string;
  confidence?: number;
  source?: string;
}

export async function recordAssetObservation(input: RecordAssetObservationInput) {
  const { companyId: actorCompanyId, role } = await requireCompanyUser();
  requireCompanyScope(input.companyId, actorCompanyId, role);

  const { recordAssetObservation: recordObs } = await memoryModule();
  return recordObs(
    input.companyId,
    input.key,
    input.label,
    input.summary,
    input.confidence ?? 0.5,
    input.source
  );
}

export interface RecordAssessmentHypothesisInput {
  companyId: string;
  key: string;
  label: string;
  summary: string;
  confidence: number;
  source?: string;
}

export async function recordAssessmentHypothesis(input: RecordAssessmentHypothesisInput) {
  const { companyId: actorCompanyId, role } = await requireCompanyUser();
  requireCompanyScope(input.companyId, actorCompanyId, role);

  const { recordAssessmentHypothesis: recordHyp } = await memoryModule();
  return recordHyp(
    input.companyId,
    input.key,
    input.label,
    input.summary,
    input.confidence,
    input.source
  );
}

export interface RecordHumanApprovedLessonInput {
  companyId: string;
  key: string;
  label: string;
  summary: string;
  source?: string;
}

export async function recordHumanApprovedLesson(input: RecordHumanApprovedLessonInput) {
  const { companyId: actorCompanyId, role } = await requireCompanyUser();
  requireCompanyScope(input.companyId, actorCompanyId, role);

  const { recordHumanApprovedLesson: recordLesson } = await memoryModule();
  return recordLesson(
    input.companyId,
    input.key,
    input.label,
    input.summary,
    input.source
  );
}

export interface LinkAssessmentMemoryInput {
  companyId: string;
  fromKey: string;
  toKey: string;
  type: "leads_to" | "exposes" | "mitigates" | "related_to" | "evidence_for";
  confidence?: number;
  evidence?: string;
}

export async function linkAssessmentMemory(input: LinkAssessmentMemoryInput) {
  const { companyId: actorCompanyId, role } = await requireCompanyUser();
  requireCompanyScope(input.companyId, actorCompanyId, role);

  const { linkAssessmentMemory: linkMem } = await memoryModule();
  return linkMem(input.companyId, {
    fromKey: input.fromKey,
    toKey: input.toKey,
    type: input.type,
    confidence: input.confidence,
    evidence: input.evidence,
  });
}

export interface GetAssessmentMemoryInput {
  companyId: string;
  type?: string;
  limit?: number;
}

export async function getAssessmentMemory(input: GetAssessmentMemoryInput) {
  const { companyId: actorCompanyId, role } = await requireCompanyUser();
  requireCompanyScope(input.companyId, actorCompanyId, role);

  const { getAssessmentMemory: getMem } = await memoryModule();
  return getMem(input.companyId, {
    type: input.type as any,
    limit: input.limit,
  });
}

// ---------------------------------------------------------------------------
// 5.7 Workflow Actions
// ---------------------------------------------------------------------------

export interface CreateWorkflowInput {
  name: string;
  description?: string;
  companyId?: string;
  triggerCron?: string;
  steps?: Array<{ name: string; tool?: string; target?: string; order?: number }>;
}

export async function createWorkflow(input: CreateWorkflowInput) {
  const { userId: actorUserId, companyId: actorCompanyId, role } = await requireCompanyUser();

  let workflowCompanyId = input.companyId;
  if (role === "admin" && input.companyId) {
    workflowCompanyId = input.companyId;
  } else {
    workflowCompanyId = actorCompanyId;
  }

  const workflow = await db.workflow.create({
    data: {
      name: input.name,
      description: input.description,
      companyId: workflowCompanyId,
      createdById: actorUserId,
      ...(input.triggerCron && {
        workflowTriggers: {
          create: {
            cron: input.triggerCron,
            enabled: true,
          },
        },
      }),
      ...(input.steps && input.steps.length > 0 && {
        steps: {
          create: input.steps.map((s, i) => ({
            name: s.name,
            order: s.order ?? i,
            tool: s.tool ?? null,
            target: s.target ?? null,
          })),
        },
      }),
    },
  });

  await recordAgentAction(
    workflowCompanyId,
    `workflow_${workflow.id}_created`,
    `Workflow created: ${input.name}`,
    `Created workflow ${workflow.id}`,
    1.0,
    "agent"
  );

  return workflow;
}

export interface UpdateWorkflowInput {
  workflowId: string;
  name?: string;
  description?: string;
  agent_prompt?: string;
  status?: string;
}

export async function updateWorkflow(input: UpdateWorkflowInput) {
  const { userId: actorUserId, companyId: actorCompanyId, role } = await requireCompanyUser();

  const workflow = await db.workflow.findUnique({
    where: { id: input.workflowId },
  });
  if (!workflow) {
    throwAgentError("workflow_not_found", `Workflow not found: ${input.workflowId}`, 404);
  }

  requireCompanyScope(workflow.companyId, actorCompanyId, role);

  const updated = await db.workflow.update({
    where: { id: input.workflowId },
    data: {
      ...(input.name !== undefined && { name: input.name }),
      ...(input.description !== undefined && { description: input.description }),
      ...(input.agent_prompt !== undefined && { agentPrompt: input.agent_prompt }),
      ...(input.status && { status: input.status }),
    },
  });

  await recordAgentAction(
    workflow.companyId,
    `workflow_${input.workflowId}_updated`,
    `Workflow updated: ${input.workflowId}`,
    `Workflow ${input.workflowId} fields updated`,
    1.0,
    "agent"
  );

  return updated;
}

export interface DeleteWorkflowInput {
  workflowId: string;
  sessionId: string;
}

export async function deleteWorkflow(input: DeleteWorkflowInput) {
  const { companyId: actorCompanyId, role } = await requireCompanyUser();

  await requireConfirmation(
    input.sessionId,
    `Delete workflow "${input.workflowId}"? This permanently removes the workflow and all its triggers, steps, and runs.`,
    "deleteWorkflow"
  );

  const workflow = await db.workflow.findUnique({
    where: { id: input.workflowId },
  });
  if (!workflow) {
    throwAgentError("workflow_not_found", `Workflow not found: ${input.workflowId}`, 404);
  }

  requireCompanyScope(workflow.companyId, actorCompanyId, role);

  await db.workflow.delete({ where: { id: input.workflowId } });

  await recordAgentAction(
    workflow.companyId,
    `workflow_${input.workflowId}_deleted`,
    `Workflow deleted: ${input.workflowId}`,
    `Workflow ${input.workflowId} deleted (cascades to triggers, steps, runs)`,
    1.0,
    "agent"
  );

  return { ok: true };
}

export interface RunWorkflowInput {
  workflowId: string;
}

export async function runWorkflow(input: RunWorkflowInput) {
  const { companyId: actorCompanyId, role } = await requireCompanyUser();

  const workflow = await db.workflow.findUnique({
    where: { id: input.workflowId },
  });
  if (!workflow) {
    throwAgentError("workflow_not_found", `Workflow not found: ${input.workflowId}`, 404);
  }

  requireCompanyScope(workflow.companyId, actorCompanyId, role);

  await db.workflowRun.create({
    data: {
      workflowId: input.workflowId,
      status: "pending",
      startedAt: new Date(),
    },
  });

  await recordAgentAction(
    workflow.companyId,
    `workflow_${input.workflowId}_run`,
    `Workflow run initiated: ${input.workflowId}`,
    `Workflow ${input.workflowId} run started`,
    1.0,
    "agent"
  );

  return { ok: true, workflowId: input.workflowId };
}

export interface SkipRunInput {
  workflowId: string;
  runId: string;
}

export async function skipRun(input: SkipRunInput) {
  const { companyId: actorCompanyId, role } = await requireCompanyUser();

  const run = await db.workflowRun.findUnique({
    where: { id: input.runId },
    include: { workflow: true },
  });
  if (!run) {
    throwAgentError("run_not_found", `Workflow run not found: ${input.runId}`, 404);
  }

  requireCompanyScope(run.workflow.companyId, actorCompanyId, role);

  await db.workflowRun.update({
    where: { id: input.runId },
    data: { status: "completed" },
  });

  await recordAgentAction(
    run.workflow.companyId,
    `workflow_run_${input.runId}_skipped`,
    `Workflow run skipped: ${input.runId}`,
    `Run ${input.runId} skipped by human action`,
    1.0,
    "agent"
  );

  return { ok: true, runId: input.runId };
}

// ---------------------------------------------------------------------------
// 5.8 Admin Actions
// ---------------------------------------------------------------------------

export interface FreezeKillSwitchInput {
  adminUserId: string;
  reason: string;
}

export interface FreezeKillSwitchOutput {
  id: string;
  frozen: boolean;
  reason: string;
  frozenBy: string;
  frozenAt: Date;
  updatedAt: Date;
}

export async function freezeKillSwitch(input: FreezeKillSwitchInput): Promise<FreezeKillSwitchOutput> {
  await requireAdminSession();

  const { freezeKillSwitch: freeze } = await synthKillModule();
  const result = await freeze(input.adminUserId, input.reason);

  await recordHumanAction(
    "global",
    `kill_switch_frozen_${Date.now()}`,
    `Kill switch frozen by admin ${input.adminUserId}`,
    `Synthetic execution blocked: ${input.reason}`,
    "admin"
  );

  return result;
}

export interface ClearKillSwitchInput {
  adminUserId: string;
}

export interface ClearKillSwitchOutput {
  id: string;
  frozen: boolean;
  reason: string;
  updatedAt: Date;
}

export async function clearKillSwitch(input: ClearKillSwitchInput): Promise<ClearKillSwitchOutput> {
  await requireAdminSession();

  const { clearKillSwitch: clear } = await synthKillModule();
  const result = await clear(input.adminUserId);

  await recordHumanAction(
    "global",
    `kill_switch_cleared_${Date.now()}`,
    `Kill switch cleared by admin ${input.adminUserId}`,
    `Synthetic execution permitted by admin action`,
    "admin"
  );

  return result;
}

export interface GetKillSwitchStateInput {}

export interface GetKillSwitchStateOutput {
  id: string;
  frozen: boolean;
  reason?: string;
  frozenBy?: string;
  frozenAt?: Date;
  updatedAt: Date;
}

export async function getKillSwitchState(input: GetKillSwitchStateInput): Promise<GetKillSwitchStateOutput> {
  await requireAuthenticatedSession();

  const { getKillSwitchState } = await synthKillModule();
  return getKillSwitchState();
}

export interface InvalidatePlanApprovalInput {
  planId: string;
  companyId: string;
  sessionId: string;
}

export async function invalidatePlanApproval(input: InvalidatePlanApprovalInput) {
  const { companyId: actorCompanyId, role } = await requireCompanyUser();
  requireCompanyScope(input.companyId, actorCompanyId, role);

  await requireConfirmation(
    input.sessionId,
    `Invalidate approval for plan ${input.planId}? This revokes the plan's human approval and requires re-approval before execution.`,
    "invalidatePlanApproval"
  );

  const { invalidatePlanApproval: invalidate } = await approvalModule();
  await invalidate(input.planId, input.companyId);

  await recordHumanAction(
    input.companyId,
    `plan_${input.planId}_approval_invalidated`,
    `Plan approval invalidated: ${input.planId}`,
    `Plan ${input.planId} approval revoked by human confirmation`,
    "admin"
  );

  return { ok: true };
}

export interface GetPendingApprovalsInput {
  companyId: string;
}

export async function getPendingApprovals(input: GetPendingApprovalsInput) {
  const { companyId: actorCompanyId, role } = await requireCompanyUser();
  requireCompanyScope(input.companyId, actorCompanyId, role);

  const { getPendingApprovals: getPending } = await approvalModule();
  return getPending(input.companyId);
}

// ---------------------------------------------------------------------------
// 5.9 Confirmation Actions
// ---------------------------------------------------------------------------

export interface AskUserInput {
  sessionId: string;
  prompt: string;
}

export async function askUser(input: AskUserInput) {
  const { userId: actorUserId } = await requireAuthenticatedSession();

  const response = await fetch(`${process.env.NEXTAUTH_URL || "http://localhost:3000"}/api/mss/ask-user`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      sessionId: input.sessionId,
      prompt: input.prompt,
    }),
  });

  if (!response.ok) {
    const errorBody = await response.json().catch(() => ({}));
    throwAgentError(
      "ask_user_failed",
      errorBody.error || `Ask-user request failed with status ${response.status}`,
      response.status
    );
  }

  return response.json();
}

export interface ApproveDestructiveCommandInput {
  sessionId: string;
  command: string;
}

export interface ApproveDestructiveCommandOutput {
  ok: true;
  approved: boolean;
  command: string;
}

export async function approveDestructiveCommand(input: ApproveDestructiveCommandInput): Promise<ApproveDestructiveCommandOutput> {
  const { userId: actorUserId } = await requireAuthenticatedSession();

  if (!input.sessionId || !input.command) {
    throwAgentError("session_id_or_command_required", "sessionId and command are required", 400);
  }

  const response = await fetch(`${process.env.NEXTAUTH_URL || "http://localhost:3000"}/api/mss/agent`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      sessionId: input.sessionId,
      command: input.command,
    }),
  });

  if (!response.ok) {
    const errorBody = await response.json().catch(() => ({}));
    throwAgentError(
      "destructive_command_failed",
      errorBody.error || `Destructive command approval failed with status ${response.status}`,
      response.status
    );
  }

  return response.json();
}
