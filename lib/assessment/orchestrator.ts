import { db } from "@/lib/db";
import { assertPlanExecutionAllowed, verifyPlanApproval, requestPlanApproval, computeScopeFingerprint, invalidatePlanApproval } from "./approval";
import {
  listPlaybooks,
  getPlaybook,
  matchPlaybookToAssetTypes,
  Playbook,
} from "./playbooks";
import {
  recordAssessmentMemory,
  recordAssetObservation,
  recordAssessmentHypothesis,
  recordHumanApprovedLesson,
  linkAssessmentMemory,
  getAssessmentMemory,
  getAssessmentMemoryEdges,
} from "./memory";
import {
  getProgram,
  getProgramScope,
  isAssetEligible,
  isAssetRestricted,
  getAssetRestriction,
  computeProgramScopeFingerprint,
  validateProgramScope,
  ProgramProfile,
  ScopeClassification,
} from "./program";

export { getProgramScope };
import { getAssessmentPlan, markPlanExecuted, AssessmentPlan } from "./planner";

// ---------------------------------------------------------------------------
// Orchestrator types (Phase 5A)
// ---------------------------------------------------------------------------

export interface AssetTypeAnalysis {
  assetTypes: string[];
  assetCountByType: Record<string, number>;
  inScopeAssets: Array<{ id: string; name: string; target: string; type: string }>;
}

export interface PlaybookSelection {
  playbook: Playbook;
  reason: string;
  confidence: number;
  missingPreconditions: string[];
  capabilityGaps: string[];
}

export interface AssessmentRecommendation {
  stageId: string;
  stageName: string;
  objective: string;
  modules: string[];
  expectedEvidence: string[];
  reasoning: string;
  prerequisites: string[];
  requiresApproval: boolean;
  priority: number; // 1 = highest
}

export interface NextAction {
  currentStage: string | null;
  knownFacts: string[];
  unresolvedQuestions: string[];
  recommendedAction: AssessmentRecommendation | null;
  reason: string;
  assetScope: ScopeClassification;
  requiredPrerequisites: string[];
  expectedEvidence: string[];
  riskAndImpact: string[];
  approvalRequired: boolean;
  approvalStatus: "none" | "pending" | "approved" | "rejected" | "revoked";
  alternativeAction: string | null;
  recalculatedAt: Date;
}

export interface OrchestratedPlan {
  programId: string;
  planId: string;
  assetTypeAnalysis: AssetTypeAnalysis;
  playbookSelections: PlaybookSelection[];
  recommendations: AssessmentRecommendation[];
  capabilityGaps: string[];
  missingPrerequisites: string[];
  previousResults: Array<{ planId: string; status: string; evidence: string }>;
  nextAction: NextAction;
}

// ---------------------------------------------------------------------------
// Dynamic Assessment Planner
// ---------------------------------------------------------------------------

export async function analyzeAssetTypes(
  companyId: string,
  groupId: string,
  programId?: string
): Promise<AssetTypeAnalysis> {
  const group = await db.companyAssetGroup.findUnique({
    where: { id: groupId },
    include: { assets: { orderBy: { createdAt: "desc" } } },
  });
  if (!group) {
    throw new Error(`Asset group not found: ${groupId}`);
  }

  // Validate group-program relationship if a programId is provided
  if (programId && group.programId && group.programId !== programId) {
    throw new Error(
      `Asset group "${groupId}" is not associated with program "${programId}" (group.programId=${group.programId})`
    );
  }

  const inScopeAssets = group.assets.filter((a) => a.inScope);
  const outOfScopeAssets = group.assets.filter((a) => !a.inScope);

  // Phase 5G-2A: enforce program-level eligibility on in-scope group assets.
  // Asset-group inScope=true never overrides program-level ineligibility.
  let eligibleInScopeAssets = inScopeAssets;
  if (programId) {
    const program = await getProgram(programId, companyId);
    if (!program) {
      throw new Error(`Program not found: ${programId}`);
    }
    const validation = validateProgramScope(
      program,
      inScopeAssets.map((a) => ({ target: a.target, type: a.type }))
    );
    if (!validation.allEligible) {
      const rejectedTargets = validation.rejected.map((r) => r.target).join(", ");
      throw new Error(
        `Asset group "${groupId}" contains assets not eligible for program "${programId}": ${rejectedTargets}. ` +
          `Rejections: ${validation.rejected.map((r) => `${r.target}: ${r.reason}`).join("; ")}`
      );
    }
    eligibleInScopeAssets = inScopeAssets.filter((a) =>
      validation.eligible.some((r) => r.target === a.target)
    );
  }

  const assetTypes = [...new Set(eligibleInScopeAssets.map((a) => a.type))];
  const assetCountByType: Record<string, number> = {};
  for (const a of eligibleInScopeAssets) {
    assetCountByType[a.type] = (assetCountByType[a.type] || 0) + 1;
  }

  return {
    assetTypes,
    assetCountByType,
    inScopeAssets: eligibleInScopeAssets.map((a) => ({
      id: a.id,
      name: a.name,
      target: a.target,
      type: a.type,
    })),
  };
}

export async function selectPlaybooks(
  assetTypes: string[],
  companyId: string
): Promise<PlaybookSelection[]> {
  const allPlaybooks = await listPlaybooks();
  const relevant = matchPlaybookToAssetTypes(allPlaybooks, assetTypes);

  const availableModules = [
    "nmap", "nuclei", "httpx", "katana", "dalfox", "sqlmap",
    "ffuf", "hydra", "masscan", "bbot", "dns_recon", "http_probe",
    "manual", "bola_idor",
  ];

  const selections: PlaybookSelection[] = [];

  for (const pb of relevant) {
    const missingPreconditions: string[] = [];
    const capabilityGaps: string[] = [];

    for (const p of pb.preconditions) {
      missingPreconditions.push(p); // preconditions are checked at execution time
    }
    for (const m of pb.applicable_modules) {
      if (!availableModules.includes(m)) {
        capabilityGaps.push(m);
      }
    }

    const confidence = capabilityGaps.length === 0 ? 0.9 :
      capabilityGaps.length <= 2 ? 0.6 : 0.3;

    selections.push({
      playbook: pb,
      reason: `Applicable to asset types: ${assetTypes.join(", ")}`,
      confidence,
      missingPreconditions,
      capabilityGaps,
    });
  }

  // Sort by confidence descending
  selections.sort((a, b) => b.confidence - a.confidence);
  return selections;
}

export async function reviewPreviousResults(
  companyId: string,
  groupId: string
): Promise<Array<{ planId: string; status: string; evidence: string }>> {
  if (!groupId) return [];
  const plans = await db.workflow.findMany({
    where: {
      companyId,
      name: { startsWith: "assessment_plan_" },
      agentPrompt: { contains: groupId }, // crude match; plans for this group
    },
    orderBy: { updatedAt: "desc" },
    take: 10,
  });

  return plans.map((p) => ({
    planId: p.id,
    status: p.status,
    evidence: p.description ?? "no description",
  }));
}

export function buildRecommendations(
  selections: PlaybookSelection[],
  previousResults: Array<{ planId: string; status: string; evidence: string }>,
  scope: ScopeClassification
): AssessmentRecommendation[] {
  const recommendations: AssessmentRecommendation[] = [];
  const completedStages = new Set<string>();

  // Track stages already completed in previous executed plans
  for (const r of previousResults) {
    if (r.status === "executed") {
      completedStages.add(r.planId);
    }
  }

  let priority = 1;
  for (const sel of selections) {
    for (const stage of sel.playbook.assessment_stages) {
      // Skip stages that would duplicate already-completed work
      if (completedStages.has(stage.stage_id)) continue;

      const missing = sel.missingPreconditions.filter(
        (p) => !scope.eligible.includes(p)
      );

      recommendations.push({
        stageId: stage.stage_id,
        stageName: stage.name,
        objective: stage.objective,
        modules: stage.modules,
        expectedEvidence: stage.expected_evidence,
        reasoning: `Playbook "${sel.playbook.name}" (${sel.playbook.category}) applies to ${sel.playbook.applicable_asset_types.join(", ")} assets. Stage "${stage.name}" objective: ${stage.objective}.${sel.capabilityGaps.length > 0 ? ` Capability gaps: ${sel.capabilityGaps.join(", ")}` : ""}`,
        prerequisites: [...sel.playbook.preconditions, ...missing],
        requiresApproval: stage.modules.some((m) => m === "bola_idor") || sel.capabilityGaps.length > 0,
        priority: priority++,
      });
    }
  }

  return recommendations;
}

export async function createOrchestratedPlan(
  companyId: string,
  programId: string,
  groupId: string,
  createdById: string,
  objective?: string
): Promise<OrchestratedPlan> {
  const program = await getProgram(programId, companyId);
  if (!program) {
    throw new Error("Program not found");
  }

  // Verify the group belongs to this company
  const group = await db.companyAssetGroup.findFirst({
    where: { id: groupId, companyId },
  });
  if (!group) {
    throw new Error("Asset group not found or not accessible");
  }

  // Analyze asset types — enforce program-level eligibility on group assets
  const assetTypeAnalysis = await analyzeAssetTypes(companyId, groupId, programId);

  // Select playbooks
  const playbookSelections = await selectPlaybooks(
    assetTypeAnalysis.assetTypes,
    companyId
  );

  // Get program scope classification
  const scope = getProgramScope(program);

  // Filter recommendations to only eligible assets
  const eligibleTargets = new Set(scope.eligible);

  // Review previous results
  const previousResults = await reviewPreviousResults(companyId, groupId);

  // Build recommendations
  const recommendations = buildRecommendations(
    playbookSelections,
    previousResults,
    scope
  );

  // Collect capability gaps and missing prerequisites
  const allCapabilityGaps = new Set<string>();
  const allMissingPrereqs = new Set<string>();
  for (const sel of playbookSelections) {
    for (const g of sel.capabilityGaps) allCapabilityGaps.add(g);
    for (const p of sel.missingPreconditions) allMissingPrereqs.add(p);
  }

  // Build the assessment plan using the existing planner
  const planInput = {
    companyId,
    groupId,
    objective: objective || `Security assessment of program "${program.name}" for asset group "${group.name}"`,
    programId,
  };

  // Use the existing createAssessmentPlan from planner
  const { createAssessmentPlan, saveAssessmentPlan } = await import("./planner");
  const plan = await createAssessmentPlan(planInput);

  // Override plan with program-specific scope and playbook selections
  plan.selectedPlaybooks = playbookSelections.map((s) => ({
    playbookId: s.playbook.playbook_id,
    name: s.playbook.name,
    category: s.playbook.category,
    reason: s.reason,
  }));
  plan.scope = {
    included: Array.from(eligibleTargets) as string[],
    excluded: scope.excluded as string[],
    restrictions: scope.restricted.map((r: { target: string; restriction: string; reason: string; source: string }) => `${r.target}: ${r.reason}`),
  };
  plan.relevantModules = Array.from(
    new Set(playbookSelections.flatMap((s) => s.playbook.applicable_modules))
  );
  plan.missingPrerequisites = Array.from(allMissingPrereqs);
  plan.riskAndImpact = [
    `Program: ${program.name} (${program.source})`,
    `Policy version: ${program.policyVersion ?? "not specified"}`,
    `Eligible assets: ${scope.eligible.length}`,
    `Excluded assets: ${scope.excluded.length}`,
    `Restricted assets: ${scope.restricted.length}`,
    `Synthetic testing only — no live external targets`,
    `Read-only tests where possible`,
    `Human approval required before execution`,
    `Approval does not transfer between programs`,
  ];

  const planId = await saveAssessmentPlan(companyId, plan, createdById);

  // Create ProgramAssessment linking the plan to the program
  const scopeFingerprint = computeProgramScopeFingerprint(program, groupId);
  await db.programAssessment.create({
    data: {
      programId,
      planId,
      scopeFingerprint,
      status: "proposed",
    },
  });

  // Record program analysis in memory
  await recordAssetObservation(
    companyId,
    `program_${programId}_analyzed`,
    `Program analyzed: ${program.name}`,
    `Program ${program.name} has ${scope.eligible.length} eligible, ${scope.excluded.length} excluded, ${scope.restricted.length} restricted assets`,
    1.0,
    "orchestrator"
  );

  // Build next action
  const nextAction = await calculateNextAction(
    companyId,
    programId,
    planId,
    recommendations,
    scope
  );

  return {
    programId,
    planId,
    assetTypeAnalysis,
    playbookSelections,
    recommendations,
    capabilityGaps: Array.from(allCapabilityGaps),
    missingPrerequisites: Array.from(allMissingPrereqs),
    previousResults,
    nextAction,
  };
}

// ---------------------------------------------------------------------------
// Next-Action Engine
// ---------------------------------------------------------------------------

export async function calculateNextAction(
  companyId: string,
  programId: string,
  planId: string,
  recommendations: AssessmentRecommendation[],
  scope: ScopeClassification
): Promise<NextAction> {
  const program = await getProgram(programId, companyId);
  if (!program) {
    throw new Error("Program not found");
  }

  const plan = await getAssessmentPlan(companyId, planId);
  if (!plan) {
    throw new Error("Assessment plan not found");
  }

  // Check approval status
  const approval = await verifyPlanApproval(planId, companyId);
  let approvalStatus: NextAction["approvalStatus"] = "none";
  if (!approval.approved) {
    if (plan.status === "rejected") approvalStatus = "rejected";
    else if (plan.status === "executed") approvalStatus = "approved";
    else approvalStatus = "pending";
  } else {
    approvalStatus = "approved";
  }

  // Known facts from program profile
  const knownFacts: string[] = [
    `Program: ${program.name} (${program.source})`,
    `Policy version: ${program.policyVersion ?? "not specified"}`,
    `Eligible assets: ${scope.eligible.join(", ") || "none"}`,
    `Excluded assets: ${scope.excluded.join(", ") || "none"}`,
    `Restricted assets: ${scope.restricted.length}`,
    `Unresolved questions: ${program.unresolvedQuestions?.length ?? 0}`,
    `Plan status: ${plan.status}`,
    `Approval status: ${approvalStatus}`,
  ];

  // Unresolved questions
  const unresolvedQuestions: string[] = [
    ...(program.unresolvedQuestions ?? []).map((q) => q.question),
    ...(approval.approved ? [] : ["Human approval required before execution"]),
  ];

  // Find the first recommendation that can proceed
  let recommendedAction: AssessmentRecommendation | null = null;
  let reason = "";
  let alternativeAction: string | null = null;
  let requiredPrerequisites: string[] = [];
  let expectedEvidence: string[] = [];
  let riskAndImpact: string[] = plan.riskAndImpact ?? [];

  for (const rec of recommendations) {
    const canProceed =
      approvalStatus === "approved" &&
      rec.prerequisites.every((p) => {
        // A prerequisite is met if it's an eligible asset target or a known capability
        return eligibleTargets(p, scope);
      });

    if (canProceed) {
      recommendedAction = rec;
      reason = `Recommended: "${rec.stageName}" — ${rec.reasoning}`;
      requiredPrerequisites = rec.prerequisites;
      expectedEvidence = rec.expectedEvidence;
      break;
    } else if (!alternativeAction) {
      alternativeAction = `Cannot proceed with "${rec.stageName}" — approval required or prerequisites missing`;
    }
  }

  if (!recommendedAction && recommendations.length > 0) {
    const first = recommendations[0];
    alternativeAction = `Start with "${first.stageName}" once approval is granted and prerequisites are met`;
    reason = "No actionable recommendation — awaiting approval and prerequisite completion";
  }

  // Current stage: the first incomplete recommendation
  const currentStage = recommendedAction ? recommendedAction.stageId : null;

  return {
    currentStage,
    knownFacts,
    unresolvedQuestions,
    recommendedAction,
    reason,
    assetScope: scope,
    requiredPrerequisites,
    expectedEvidence,
    riskAndImpact,
    approvalRequired: approvalStatus !== "approved",
    approvalStatus,
    alternativeAction,
    recalculatedAt: new Date(),
  };
}

function eligibleTargets(prereq: string, scope: ScopeClassification): boolean {
  // A prerequisite target is "eligible" if it appears in the eligible scope
  return scope.eligible.includes(prereq);
}

// ---------------------------------------------------------------------------
// Recalculate next action when new evidence/results arrive
// ---------------------------------------------------------------------------

export async function recalculateNextAction(
  companyId: string,
  programId: string,
  planId: string
): Promise<NextAction> {
  const program = await getProgram(programId, companyId);
  if (!program) throw new Error("Program not found");

  const scope = getProgramScope(program);
  const plan = await getAssessmentPlan(companyId, planId);
  if (!plan) throw new Error("Assessment plan not found");

  // Rebuild recommendations from playbook selections
  const playbookSelections: Array<{
    playbook: { playbook_id: string; name: string; category: string; applicable_asset_types: string[]; preconditions: string[]; applicable_modules: string[]; assessment_stages: Array<{ stage_id: string; name: string; objective: string; modules: string[]; expected_evidence: string[] }> };
    reason: string;
    confidence: number;
    missingPreconditions: string[];
    capabilityGaps: string[];
  }> = [];

  for (const sel of plan.selectedPlaybooks) {
    const pb = await getPlaybook(sel.playbookId);
    if (pb) {
      playbookSelections.push({
        playbook: pb as any,
        reason: sel.reason,
        confidence: 0.8,
        missingPreconditions: [],
        capabilityGaps: [],
      });
    }
  }

  const previousResults = await reviewPreviousResults(companyId, plan.assetGroupId);
  const recommendations = buildRecommendations(
    playbookSelections as any,
    previousResults,
    scope
  );

  return calculateNextAction(companyId, programId, planId, recommendations, scope);
}

// ---------------------------------------------------------------------------
// Approval enforcement for orchestrated plans
// ---------------------------------------------------------------------------

export async function requestOrchestratedApproval(
  planId: string,
  companyId: string,
  programId: string,
  requestingUserId: string
): Promise<{ approvalTokenId: string; expiresAt: Date; scopeFingerprint: string }> {
  const program = await getProgram(programId, companyId);
  if (!program) throw new Error("Program not found");

  const plan = await getAssessmentPlan(companyId, planId);
  if (!plan) throw new Error("Assessment plan not found");

  // Compute scope fingerprint based on program scope
  const scopeFingerprint = computeProgramScopeFingerprint(program, plan.assetGroupId);

  const result = await requestPlanApproval({
    planId,
    companyId,
    workflowId: planId,
    assetGroupId: plan.assetGroupId,
    scopeFingerprint,
    requestingUserId,
  });

  // Update the ProgramAssessment with the fingerprint
  await db.programAssessment.updateMany({
    where: { planId, programId },
    data: { scopeFingerprint },
  });

  return {
    approvalTokenId: result.approvalTokenId,
    expiresAt: result.expiresAt,
    scopeFingerprint,
  };
}

export async function executeOrchestratedPlan(
  planId: string,
  companyId: string
): Promise<{ approved: true; scopeFingerprint: string; approvedBy: string; approvedAt: string }> {
  // This is the execution boundary — asserts Phase 4D approval before any
  // execution action is accepted. Cannot be bypassed.
  return assertPlanExecutionAllowed(planId, companyId);
}

export async function markOrchestratedPlanExecuted(
  planId: string,
  companyId: string
): Promise<void> {
  // markPlanExecuted already asserts approval internally
  await markPlanExecuted(planId, companyId);

  // Update ProgramAssessment status
  const pa = await db.programAssessment.findFirst({ where: { planId } });
  if (pa) {
    await db.programAssessment.update({
      where: { id: pa.id },
      data: { status: "executed", updatedAt: new Date() },
    });
  }
}

export async function revokeOrchestratedApproval(
  planId: string,
  companyId: string
): Promise<void> {
  await invalidatePlanApproval(planId, companyId);

  const pa = await db.programAssessment.findFirst({ where: { planId } });
  if (pa) {
    await db.programAssessment.update({
      where: { id: pa.id },
      data: { status: "revoked", revokedAt: new Date(), updatedAt: new Date() },
    });
  }
}

// ---------------------------------------------------------------------------
// Memory recording for orchestration
// ---------------------------------------------------------------------------

export async function recordOrchestrationHypothesis(
  companyId: string,
  programId: string,
  key: string,
  label: string,
  summary: string,
  confidence: number,
  source?: string
) {
  return recordAssessmentHypothesis(companyId, key, label, summary, confidence, source);
}

export async function recordOrchestrationObservation(
  companyId: string,
  programId: string,
  key: string,
  label: string,
  summary: string,
  confidence: number,
  source?: string
) {
  return recordAssetObservation(companyId, key, label, summary, confidence, source);
}

export async function recordOrchestrationLesson(
  companyId: string,
  key: string,
  label: string,
  summary: string,
  source?: string
) {
  return recordHumanApprovedLesson(companyId, key, label, summary, source);
}

export async function linkOrchestrationMemory(
  companyId: string,
  fromKey: string,
  toKey: string,
  type: "leads_to" | "exposes" | "mitigates" | "related_to" | "evidence_for",
  confidence: number,
  evidence?: string
) {
  return linkAssessmentMemory(companyId, { fromKey, toKey, type, confidence, evidence });
}

export async function getOrchestrationMemory(
  companyId: string,
  type?: "general_knowledge" | "reusable_playbook" | "asset_specific_observation" | "assessment_hypothesis" | "verified_finding" | "human_approved_lesson"
) {
  return getAssessmentMemory(companyId, { type, limit: 100 });
}

export async function getOrchestrationMemoryEdges(companyId: string) {
  return getAssessmentMemoryEdges(companyId);
}
