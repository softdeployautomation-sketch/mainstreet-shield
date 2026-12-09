import { db } from "@/lib/db";
import { verifyPlanApproval } from "./approval";
import {
  listPlaybooks,
  getPlaybook,
  matchPlaybookToAssetTypes,
  identifyMissingPreconditions,
  identifyCapabilityGaps,
  Playbook,
} from "./playbooks";
import {
  recordAssessmentMemory,
  recordAssetObservation,
  linkAssessmentMemory,
} from "./memory";
import { validateProgramScope } from "./program";

export interface AssetGroupContext {
  groupId: string;
  groupName: string;
  assets: Array<{
    id: string;
    name: string;
    type: string;
    target: string;
    inScope: boolean;
    details?: string | null;
  }>;
  companyId: string;
}

export interface AssessmentPlan {
  planId: string;
  assetGroupId: string;
  assetGroupName: string;
  scope: {
    included: string[];
    excluded: string[];
    restrictions: string[];
  };
  assessmentObjective: string;
  selectedPlaybooks: Array<{
    playbookId: string;
    name: string;
    category: string;
    reason: string;
  }>;
  proposedStages: Array<{
    stageId: string;
    name: string;
    objective: string;
    modules: string[];
    expectedEvidence: string[];
    requiresApproval: boolean;
    prerequisites: string[];
  }>;
  relevantModules: string[];
  prerequisites: string[];
  missingPrerequisites: string[];
  expectedEvidence: string[];
  riskAndImpact: string[];
  requiredApprovals: Array<{
    action: string;
    assetGroupId: string;
    scope: string;
    reason: string;
  }>;
  estimatedResourceRequirements: {
    estimatedHours: number;
    modulesRequired: string[];
    humanReviewNeeded: boolean;
  };
  completionCriteria: string[];
  createdAt: string;
  status: "proposed" | "approved" | "rejected" | "executed";
}

interface PlanInput {
  companyId: string;
  groupId: string;
  objective?: string;
  /** Optional program ID for program-level scope enforcement. */
  programId?: string;
}

export async function createAssessmentPlan(input: PlanInput): Promise<AssessmentPlan> {
  const { companyId, groupId, objective, programId } = input;

  const group = await db.companyAssetGroup.findUnique({
    where: { id: groupId },
    include: { assets: { orderBy: { createdAt: "desc" } } },
  });

  if (!group) {
    throw new Error(`Asset group not found: ${groupId}`);
  }

  const userId = await getUserIdFromCompany(companyId);
  const company = await db.company.findUnique({ where: { id: companyId } });
  if (!company || company.userId !== userId) {
    throw new Error("Forbidden: asset group belongs to a different company");
  }

  // Phase 5G-2A: if a programId is provided, enforce program-level scope.
  // Asset-group inScope=true never overrides program-level ineligibility.
  let eligibleInScopeAssets = group.assets.filter((a) => a.inScope);
  if (programId) {
    // Validate group-program relationship
    if (group.programId && group.programId !== programId) {
      throw new Error(
        `Asset group "${groupId}" is not associated with program "${programId}" (group.programId=${group.programId})`
      );
    }

    // Need to load the program — import dynamically to avoid circular dependency
    const { getProgram } = await import("./program");
    const program = await getProgram(programId, companyId);
    if (!program) {
      throw new Error(`Program not found: ${programId}`);
    }

    const validation = validateProgramScope(
      program,
      eligibleInScopeAssets.map((a) => ({ target: a.target, type: a.type }))
    );
    if (!validation.allEligible) {
      const rejectedTargets = validation.rejected.map((r) => r.target).join(", ");
      throw new Error(
        `Asset group "${groupId}" contains assets not eligible for program "${programId}": ${rejectedTargets}. ` +
          `Rejections: ${validation.rejected.map((r) => `${r.target}: ${r.reason}`).join("; ")}`
      );
    }
    eligibleInScopeAssets = group.assets.filter((a) =>
      a.inScope && validation.eligible.some((r) => r.target === a.target)
    );
  }

  const assetTypes = [...new Set(eligibleInScopeAssets.map((a) => a.type))];
  const inScopeAssets = eligibleInScopeAssets;
  const outOfScopeAssets = group.assets.filter((a) => !a.inScope);

  const scopeRestrictions: string[] = [];
  if (outOfScopeAssets.length > 0) {
    scopeRestrictions.push(
      `${outOfScopeAssets.length} asset(s) out of scope and excluded from assessment`
    );
  }
  if (inScopeAssets.length === 0) {
    scopeRestrictions.push("No assets in scope for this group");
  }

  const allPlaybooks = await listPlaybooks();
  const relevantPlaybooks = matchPlaybookToAssetTypes(allPlaybooks, assetTypes);

  const applicableModules = new Set<string>();
  const allPrerequisites = new Set<string>();
  const allExpectedEvidence = new Set<string>();

  for (const pb of relevantPlaybooks) {
    for (const m of pb.applicable_modules) applicableModules.add(m);
    for (const p of pb.preconditions) allPrerequisites.add(p);
    for (const e of pb.expected_evidence) allExpectedEvidence.add(e);
  }

  const assetMetadata: Record<string, unknown> = {};
  for (const asset of inScopeAssets) {
    if (asset.details) {
      try {
        const parsed = JSON.parse(asset.details);
        Object.assign(assetMetadata, parsed);
      } catch {
        assetMetadata[`asset_${asset.id}_details`] = asset.details;
      }
    }
  }

  const missingPreconditions = identifyMissingPreconditions(
    relevantPlaybooks[0] || ({} as Playbook),
    assetMetadata
  );

  const availableModules = [
    "nmap", "nuclei", "httpx", "katana", "dalfox", "sqlmap",
    "ffuf", "hydra", "masscan", "bbot", "dns_recon", "http_probe",
    "manual", "bola_idor",
  ];

  const capabilityGaps = identifyCapabilityGaps(
    relevantPlaybooks[0] || ({} as Playbook),
    availableModules
  );

  const proposedStages = relevantPlaybooks.flatMap((pb) =>
    pb.assessment_stages.map((stage) => ({
      stageId: stage.stage_id,
      name: stage.name,
      objective: stage.objective,
      modules: stage.modules,
      expectedEvidence: stage.expected_evidence,
      requiresApproval:
        stage.modules.some((m) => m === "bola_idor") ||
        stage.modules.some((m) => !availableModules.includes(m)),
      prerequisites: [...pb.preconditions],
    }))
  );

  const requiredApprovals = proposedStages
    .filter((s) => s.requiresApproval)
    .map((s) => ({
      action: `Execute ${s.name} stage`,
      assetGroupId: groupId,
      scope: `Assets: ${inScopeAssets.map((a) => a.target).join(", ")}`,
      reason: `Stage "${s.name}" uses modules that may require human approval or are not yet available`,
    }));

  const plan: AssessmentPlan = {
    planId: `plan_${groupId}_${Date.now()}`,
    assetGroupId: groupId,
    assetGroupName: group.name,
    scope: {
      included: inScopeAssets.map((a) => a.target),
      excluded: outOfScopeAssets.map((a) => a.target),
      restrictions: scopeRestrictions,
    },
    assessmentObjective:
      objective ||
      `Security assessment of ${group.name} (${inScopeAssets.length} in-scope asset(s))`,
    selectedPlaybooks: relevantPlaybooks.map((pb) => ({
      playbookId: pb.playbook_id,
      name: pb.name,
      category: pb.category,
      reason: `Applicable to asset types: ${assetTypes.join(", ")}`,
    })),
    proposedStages,
    relevantModules: Array.from(applicableModules),
    prerequisites: Array.from(allPrerequisites),
    missingPrerequisites: missingPreconditions,
    expectedEvidence: Array.from(allExpectedEvidence),
    riskAndImpact: [
      "Synthetic testing only — no live external targets",
      "Read-only tests where possible",
      "Human approval required before execution",
      "Approval does not transfer between asset groups",
    ],
    requiredApprovals,
    estimatedResourceRequirements: {
      estimatedHours: proposedStages.length * 2,
      modulesRequired: Array.from(applicableModules),
      humanReviewNeeded: requiredApprovals.length > 0,
    },
    completionCriteria: [
      "All stages marked complete",
      "No pending approvals blocking completion",
      "Human review completed for any confirmed findings",
    ],
    createdAt: new Date().toISOString(),
    status: "proposed",
  };

  await recordAssetObservation(
    companyId,
    `asset_group_${groupId}_analyzed`,
    `Asset group analyzed: ${group.name}`,
    `Asset group ${group.name} has ${inScopeAssets.length} in-scope assets of types ${assetTypes.join(", ")}`,
    1.0,
    "assessment_planner"
  );

  if (relevantPlaybooks.length > 0) {
    await linkAssessmentMemory(companyId, {
      fromKey: `asset_group_${groupId}_analyzed`,
      toKey: relevantPlaybooks[0].playbook_id,
      type: "related_to",
      confidence: 0.8,
      evidence: `Playbook ${relevantPlaybooks[0].name} matched to asset group ${group.name}`,
    });
  }

  return plan;
}

export async function getAssessmentPlan(
  companyId: string,
  planId: string
): Promise<AssessmentPlan | null> {
  const workflow = await db.workflow.findFirst({
    where: {
      id: planId,
      companyId,
      name: { startsWith: "assessment_plan_" },
    },
    include: { steps: { orderBy: { order: "asc" } } },
  });

  if (!workflow) return null;

  const planData = workflow.agentPrompt
    ? (JSON.parse(workflow.agentPrompt) as AssessmentPlan)
    : null;

  if (!planData) return null;

  return {
    ...planData,
    planId: workflow.id,
  } as AssessmentPlan;
}

export async function listAssessmentPlans(
  companyId: string
): Promise<AssessmentPlan[]> {
  const workflows = await db.workflow.findMany({
    where: {
      companyId,
      name: { startsWith: "assessment_plan_" },
    },
    include: { steps: { orderBy: { order: "asc" } } },
    orderBy: { updatedAt: "desc" },
  });

  return workflows.map((w) => {
    const planData = w.agentPrompt
      ? (JSON.parse(w.agentPrompt) as AssessmentPlan)
      : null;
    return {
      ...planData,
      planId: w.id,
    } as AssessmentPlan;
  });
}

export async function saveAssessmentPlan(
  companyId: string,
  plan: AssessmentPlan,
  createdById: string
): Promise<string> {
  const workflow = await db.workflow.create({
    data: {
      companyId,
      name: `assessment_plan_${plan.assetGroupId}_${Date.now()}`,
      description: plan.assessmentObjective,
      agentPrompt: JSON.stringify(plan),
      status: plan.status,
      createdById,
      steps: {
        create: plan.proposedStages.map((s, i) => ({
          name: s.name,
          order: i,
          tool: s.modules[0] ?? null,
          target: plan.scope.included[0] ?? null,
        })),
      },
    },
  });

  return workflow.id;
}

export async function updatePlanStatus(
  companyId: string,
  planId: string,
  status: "proposed" | "approved" | "rejected" | "executed"
): Promise<void> {
  // Direct transitions to approved/rejected/executed are intentionally
  // blocked: approval/rejection must go through the human approval decision
  // flow (requestPlanApproval -> decidePlanApproval), and executed must be
  // set by the execution layer only after approval verification
  // (markPlanExecuted). This keeps enforcement out of a bare status field.
  if (status === "approved") {
    throw new Error(
      "Direct approval not allowed — use the human approval decision flow (request approval, then a reviewer decides via the approval token)."
    );
  }
  if (status === "rejected") {
    throw new Error(
      "Direct rejection not allowed — use the human approval decision flow."
    );
  }
  if (status === "executed") {
    throw new Error(
      "Execution status is set by the execution layer only after approval verification — use markPlanExecuted."
    );
  }

  // Reopening to "proposed" invalidates any prior approval: renewed approval
  // is required before the plan can execute again.
  const current = await db.workflow.findFirst({
    where: { id: planId, companyId, name: { startsWith: "assessment_plan_" } },
    select: { status: true, agentPrompt: true },
  });
  if (current && current.status === "approved") {
    const planData = current.agentPrompt ? JSON.parse(current.agentPrompt) : null;
    await db.workflow.update({
      where: { id: planId, companyId },
      data: {
        status: "proposed",
        agentPrompt: JSON.stringify({
          ...planData,
          status: "proposed",
          approvedBy: null,
          approvedAt: null,
          approvalScopeFingerprint: null,
          approvalTokenId: null,
          approvalComments: null,
        }),
      },
    });
  } else {
    await db.workflow.update({
      where: { id: planId, companyId },
      data: { status: "proposed" },
    });
  }
}

/**
 * Execution-layer helper: mark an assessment plan as executed only after the
 * approval boundary has been verified. Asserts approval first so an execution
 * can never be recorded for a plan that is not approved.
 */
export async function markPlanExecuted(
  planId: string,
  companyId: string
): Promise<void> {
  await assertPlanExecutionApproval(planId, companyId);

  const workflow = await db.workflow.findFirst({
    where: { id: planId, companyId, name: { startsWith: "assessment_plan_" } },
    select: { agentPrompt: true },
  });
  if (!workflow) {
    throw new Error("Assessment plan not found");
  }
  const planData = workflow.agentPrompt ? JSON.parse(workflow.agentPrompt) : null;
  if (!planData) {
    throw new Error("Plan data not found");
  }

  await db.workflow.update({
    where: { id: planId, companyId },
    data: {
      status: "executed",
      agentPrompt: JSON.stringify({ ...planData, status: "executed" }),
    },
  });
}

/**
 * Thin alias kept so planner.ts can self-contain the execution assertion
 * without importing assertPlanExecutionAllowed (avoids a circular import
 * between planner.ts and approval.ts).
 */
async function assertPlanExecutionApproval(
  planId: string,
  companyId: string
): Promise<void> {
  const result = await verifyPlanApproval(planId, companyId);
  if (!result.approved) {
    throw new Error(
      `Assessment plan execution not approved: ${result.reason ?? "unknown"}`
    );
  }
}

async function getUserIdFromCompany(companyId: string): Promise<string> {
  const company = await db.company.findUnique({
    where: { id: companyId },
    select: { userId: true },
  });
  if (!company) throw new Error("Company not found");
  return company.userId;
}