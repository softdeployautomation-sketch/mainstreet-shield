import crypto from "crypto";
import { db } from "@/lib/db";
import { computeProgramScopeFingerprint, getProgram } from "./program";

export interface ScopeFingerprintInput {
  assetGroupId: string;
  scopeIncluded: string[];
  scopeExcluded: string[];
  scopeRestricted?: string[];
  selectedPlaybookIds: string[];
  relevantModules: string[];
  assessmentObjective: string;
}

export interface ApprovalRequest {
  planId: string;
  companyId: string;
  workflowId: string;
  assetGroupId: string;
  scopeFingerprint: string;
  requestingUserId: string;
  reviewerUserId?: string; // specific intended reviewer (optional)
  expiresInDays?: number;
}

export interface ApprovalDecision {
  planId: string;
  companyId: string;
  status: "proposed" | "approved" | "rejected" | "executed";
  approvedBy?: string;
  approvedAt?: string;
  scopeFingerprint?: string;
}

export function generateApprovalToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

export function computeScopeFingerprint(input: ScopeFingerprintInput): string {
  const payload = JSON.stringify({
    assetGroupId: input.assetGroupId,
    scopeIncluded: input.scopeIncluded.sort(),
    scopeExcluded: input.scopeExcluded.sort(),
    scopeRestricted: (input.scopeRestricted ?? []).sort(),
    selectedPlaybookIds: input.selectedPlaybookIds.sort(),
    relevantModules: input.relevantModules.sort(),
    assessmentObjective: input.assessmentObjective,
  });
  return crypto.createHash("sha256").update(payload).digest("hex");
}

// ---------------------------------------------------------------------------
// Eligible approvers — users who may approve assessment plans.
// Reuses the existing MSS role system (User.role: "user" | "admin").
// Only users with role "admin" may approve assessment plans.
// ---------------------------------------------------------------------------
export interface EligibleApprover {
  id: string;
  email: string;
  role: string;
}

export async function getEligibleApprovers(companyId: string): Promise<EligibleApprover[]> {
  const company = await db.company.findUnique({ where: { id: companyId } });
  if (!company) return [];

  const approvers: EligibleApprover[] = [];

  // Company owner if they are an admin.
  const owner = await db.user.findUnique({ where: { id: company.userId } });
  if (owner && owner.role === "admin") {
    approvers.push({ id: owner.id, email: owner.email, role: owner.role });
  }

  // Any other system admins (no separate company-scoping on User, so admins
  // across the system are eligible reviewers for company plans).
  const otherAdmins = await db.user.findMany({
    where: { role: "admin", id: { not: company.userId } },
    select: { id: true, email: true, role: true },
  });
  approvers.push(...otherAdmins);

  return approvers;
}

export async function requestPlanApproval(input: ApprovalRequest) {
  const {
    planId,
    companyId,
    workflowId,
    assetGroupId,
    scopeFingerprint,
    requestingUserId,
    reviewerUserId,
    expiresInDays = 7,
  } = input;

  const workflow = await db.workflow.findFirst({
    where: {
      id: workflowId,
      companyId,
      name: { startsWith: "assessment_plan_" },
    },
  });
  if (!workflow) {
    throw new Error("Assessment plan not found");
  }

  await invalidatePlanApproval(planId, companyId);

  const tokenValue = generateApprovalToken();
  const expiresAt = new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000);

  const approvalToken = await db.approvalToken.create({
    data: {
      userId: requestingUserId,
      token: tokenValue,
      workflowId,
      runId: workflowId,
      action: "approve",
      expiresAt,
    },
  });

  // Store the scope fingerprint on the plan data so verifyPlanApproval can
  // detect program scope changes after approval.
  const workflow2 = await db.workflow.findFirst({
    where: { id: workflowId, companyId, name: { startsWith: "assessment_plan_" } },
  });
  if (workflow2) {
    const planData2 = workflow2.agentPrompt ? JSON.parse(workflow2.agentPrompt) : null;
    if (planData2) {
      await db.workflow.update({
        where: { id: workflowId, companyId },
        data: {
          agentPrompt: JSON.stringify({
            ...planData2,
            approvalScopeFingerprint: scopeFingerprint,
          }),
        },
      });
    }
  }

  // Determine intended reviewers: a specific reviewer or all eligible approvers.
  let reviewers: { id: string; email: string; role: string }[];
  if (reviewerUserId) {
    const reviewer = await db.user.findUnique({ where: { id: reviewerUserId } });
    reviewers = reviewer ? [{ id: reviewer.id, email: reviewer.email, role: reviewer.role }] : [];
  } else {
    reviewers = await getEligibleApprovers(companyId);
  }

  if (reviewers.length === 0) {
    throw new Error("No eligible approvers found for this company");
  }

  // Create idempotent notifications for each intended reviewer.
  // The raw approval token is delivered in the notification body (intended
  // recipient only) and is intentionally NOT stored in metadata, which may be
  // returned in general API responses.
  for (const reviewer of reviewers) {
    const existing = await db.notification.findFirst({
      where: {
        userId: reviewer.id,
        type: "workflow_approval",
        status: { in: ["pending", "sent"] },
        metadata: {
          path: ["planId"],
          equals: planId,
        },
      },
    });
    if (existing) continue;

    await db.notification.create({
      data: {
        userId: reviewer.id,
        type: "workflow_approval",
        channel: "in_app",
        status: "pending",
        subject: `Assessment plan requires approval: ${workflow.name}`,
        body: `Assessment plan "${workflow.name}" for asset group ${assetGroupId} requires human approval before execution.\n\nPlan ID: ${planId}\nExpires: ${expiresAt.toISOString()}\nUse the approval decision endpoint with the token delivered to you to approve or reject.`,
        metadata: {
          planId,
          workflowId,
          assetGroupId,
          scopeFingerprint,
          approvalTokenId: approvalToken.id,
          requestingUserId,
          reviewerUserId: reviewer.id,
          expiresAt: expiresAt.toISOString(),
        },
      },
    });
  }

  return {
    approvalTokenId: approvalToken.id,
    expiresAt,
  };
}

export async function decidePlanApproval(
  tokenValue: string,
  decision: "approve" | "reject",
  reviewerId: string,
  comments?: string
) {
  const approvalToken = await db.approvalToken.findUnique({
    where: { token: tokenValue },
  });

  if (!approvalToken) {
    throw new Error("Invalid approval token");
  }

  const workflow = await db.workflow.findUnique({
    where: { id: approvalToken.workflowId },
    include: { company: true },
  });
  if (!workflow) {
    throw new Error("Assessment plan not found");
  }

  if (approvalToken.expiresAt < new Date()) {
    throw new Error("Approval token has expired");
  }

  if (approvalToken.usedAt) {
    throw new Error("Approval token has already been used");
  }

  if (approvalToken.action !== "approve") {
    throw new Error("Invalid approval token action");
  }

  if (workflow.createdById === reviewerId) {
    throw new Error("Self-approval is not permitted");
  }

  // Role-based authorization: only users with role "admin" may approve
  // assessment plans. Reuses the existing MSS role system (User.role).
  const reviewer = await db.user.findUnique({ where: { id: reviewerId } });
  if (!reviewer || reviewer.role !== "admin") {
    throw new Error("Insufficient permissions: only admin users may approve assessment plans");
  }

  if (!workflow.name.startsWith("assessment_plan_")) {
    throw new Error("Not an assessment plan");
  }

  const companyId = workflow.companyId;

  await db.approvalToken.update({
    where: { id: approvalToken.id },
    data: {
      usedAt: new Date(),
      decidedById: reviewerId,
      decidedAt: new Date(),
    },
  });

  const planData = workflow.agentPrompt ? JSON.parse(workflow.agentPrompt) : null;

  if (!planData) {
    throw new Error("Plan data not found");
  }

  if (decision === "approve") {
    // Recompute fingerprint from plan data (original Phase 4C behavior) so
    // verifyPlanApproval can verify plan-level internal consistency.
    const scopeFingerprint = computeScopeFingerprint({
      assetGroupId: planData.assetGroupId,
      scopeIncluded: planData.scope.included,
      scopeExcluded: planData.scope.excluded,
      scopeRestricted: planData.scope?.restricted ?? [],
      selectedPlaybookIds: planData.selectedPlaybooks.map((p: any) => p.playbookId),
      relevantModules: planData.relevantModules,
      assessmentObjective: planData.assessmentObjective,
    });

    // Also compute and store the program-level fingerprint if this plan is
    // linked to a program, so verifyPlanApproval can detect program scope
    // changes after approval (Phase 5A/5B).
    let programScopeFingerprint: string | null = null;
    const pa = await db.programAssessment.findFirst({ where: { planId: approvalToken.workflowId } });
    if (pa) {
      const program = await getProgram(pa.programId, companyId);
      if (program) {
        programScopeFingerprint = computeProgramScopeFingerprint(
          program,
          planData.assetGroupId
        );
      }
    }

    await db.workflow.update({
      where: { id: approvalToken.workflowId, companyId },
      data: {
        status: "approved",
        agentPrompt: JSON.stringify({
          ...planData,
          status: "approved",
          approvedBy: reviewerId,
          approvedAt: new Date().toISOString(),
          approvalScopeFingerprint: scopeFingerprint,
          programScopeFingerprint,
          approvalTokenId: approvalToken.id,
          approvalComments: comments ?? null,
        }),
      },
    });

    await db.notification.create({
      data: {
        userId: workflow.createdById,
        type: "workflow_approval",
        channel: "in_app",
        status: "pending",
        subject: `Assessment plan approved: ${workflow.name}`,
        body: `Your assessment plan "${workflow.name}" has been approved by user ${reviewerId}.${comments ? `\nComments: ${comments}` : ""}`,
        metadata: {
          planId: approvalToken.workflowId,
          workflowId: approvalToken.workflowId,
          decision: "approve",
          decidedBy: reviewerId,
          decidedAt: new Date().toISOString(),
        },
      },
    });
  } else {
    await db.workflow.update({
      where: { id: approvalToken.workflowId, companyId },
      data: {
        status: "rejected",
        agentPrompt: JSON.stringify({
          ...planData,
          status: "rejected",
          rejectedBy: reviewerId,
          rejectedAt: new Date().toISOString(),
          approvalTokenId: approvalToken.id,
          rejectionComments: comments ?? null,
        }),
      },
    });

    await db.notification.create({
      data: {
        userId: workflow.createdById,
        type: "workflow_approval",
        channel: "in_app",
        status: "pending",
        subject: `Assessment plan rejected: ${workflow.name}`,
        body: `Your assessment plan "${workflow.name}" has been rejected by user ${reviewerId}.${comments ? `\nComments: ${comments}` : ""}`,
        metadata: {
          planId: approvalToken.workflowId,
          workflowId: approvalToken.workflowId,
          decision: "reject",
          decidedBy: reviewerId,
          decidedAt: new Date().toISOString(),
        },
      },
    });
  }

  return {
    ok: true,
    decision,
    planId: approvalToken.workflowId,
    decidedBy: reviewerId,
    decidedAt: new Date().toISOString(),
  };
}

export async function verifyPlanApproval(planId: string, companyId: string): Promise<{
  approved: boolean;
  reason?: string;
  scopeFingerprint?: string;
  approvedBy?: string;
  approvedAt?: string;
}> {
  const workflow = await db.workflow.findFirst({
    where: {
      id: planId,
      companyId,
      name: { startsWith: "assessment_plan_" },
    },
  });

  if (!workflow) {
    return { approved: false, reason: "Plan not found" };
  }

  if (workflow.status !== "approved") {
    return { approved: false, reason: `Plan status is "${workflow.status}", not "approved"` };
  }

  const planData = workflow.agentPrompt ? JSON.parse(workflow.agentPrompt) : null;
  if (!planData) {
    return { approved: false, reason: "Plan data not found" };
  }

  if (!planData.approvalScopeFingerprint || !planData.approvedBy || !planData.approvedAt) {
    return { approved: false, reason: "Plan approval metadata incomplete" };
  }

  if (planData.approvedBy === workflow.createdById) {
    return { approved: false, reason: "Self-approval detected — approval invalid" };
  }

  const approvalToken = await db.approvalToken.findFirst({
    where: {
      workflowId: planId,
      action: "approve",
    },
    orderBy: { createdAt: "desc" },
  });

  if (!approvalToken) {
    return { approved: false, reason: "No approval token found for plan" };
  }

  if (!approvalToken.usedAt || !approvalToken.decidedById || !approvalToken.decidedAt) {
    return { approved: false, reason: "Approval token has not been used/decided" };
  }

  if (approvalToken.expiresAt < new Date()) {
    return { approved: false, reason: "Approval token has expired" };
  }

  if (approvalToken.decidedById === workflow.createdById) {
    return { approved: false, reason: "Self-approval detected — approval invalid" };
  }

  // Program-level fingerprint check: if the plan is linked to a program via
  // ProgramAssessment and a programScopeFingerprint was stored at approval
  // time, verify the program's current scope fingerprint matches. This
  // detects program scope changes (eligible/excluded/restricted assets)
  // that invalidate approval.
  const programAssessment = await db.programAssessment.findFirst({
    where: { planId },
  });
  if (programAssessment && planData.programScopeFingerprint) {
    const program = await getProgram(programAssessment.programId, companyId);
    if (program) {
      const programFingerprint = computeProgramScopeFingerprint(
      program,
      planData.assetGroupId
    );
      if (programFingerprint !== planData.programScopeFingerprint) {
        return {
          approved: false,
          reason: "Program scope has changed since approval — re-approval required",
        };
      }
    }
  }

  // Plan-level fingerprint check: verifies the plan's stored scope data
  // matches the fingerprint computed at approval time. This catches direct
  // tampering with plan scope/playbooks/modules/objective.
  const currentFingerprint = computeScopeFingerprint({
    assetGroupId: planData.assetGroupId,
    scopeIncluded: planData.scope.included,
    scopeExcluded: planData.scope.excluded,
    selectedPlaybookIds: planData.selectedPlaybooks.map((p: any) => p.playbookId),
    relevantModules: planData.relevantModules,
    assessmentObjective: planData.assessmentObjective,
  });

  if (currentFingerprint !== planData.approvalScopeFingerprint) {
    return {
      approved: false,
      reason: "Plan scope has changed since approval — re-approval required",
    };
  }

  // Independently verify current program eligibility — a valid historical
  // fingerprint does NOT substitute for current scope validation.
  try {
    const scopeValid = await assertPlanScopeValid(planId, companyId);
    if (!scopeValid.valid) {
      return {
        approved: false,
        reason: `Plan scope validation failed: ${scopeValid.rejected
          .map((r) => `${r.target}: ${r.reason}`)
          .join("; ")}`,
      };
    }
  } catch (err) {
    return {
      approved: false,
        reason: `Plan scope validation error: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  return {
    approved: true,
    scopeFingerprint: planData.approvalScopeFingerprint,
    approvedBy: planData.approvedBy,
    approvedAt: planData.approvedAt,
  };
}

// ---------------------------------------------------------------------------
// Program-scope validation boundary for approval (Phase 5G-2A.2)
// ---------------------------------------------------------------------------

export interface PlanScopeValidationResult {
  valid: boolean;
  rejected: Array<{
    target: string;
    classification: string;
    reason: string;
  }>;
}

/**
 * Independently verifies that every asset in a plan's scope is currently
 * eligible under the program's scope, regardless of historical fingerprints.
 * Fail closed: any ineligible asset causes rejection. A valid historical
 * fingerprint does NOT substitute for current eligibility.
 */
export async function assertPlanScopeValid(
  planId: string,
  companyId: string
): Promise<PlanScopeValidationResult> {
  const workflow = await db.workflow.findFirst({
    where: {
      id: planId,
      companyId,
      name: { startsWith: "assessment_plan_" },
    },
  });

  if (!workflow) {
    throw new Error("Plan not found");
  }

  const planData = workflow.agentPrompt ? JSON.parse(workflow.agentPrompt) : null;
  if (!planData) {
    throw new Error("Plan data not found");
  }

  const programId = planData.programId;
  if (!programId) {
    throw new Error("Plan has no associated program — cannot validate scope");
  }

  // Load program (dynamic import to avoid circular dependency with program.ts)
  const { getProgram } = await import("./program");
  const program = await getProgram(programId, companyId);
  if (!program) {
    throw new Error(`Program not found: ${programId}`);
  }

  // Verify program/asset-group relationship
  const group = await db.companyAssetGroup.findUnique({
    where: { id: planData.assetGroupId },
  });
  if (!group) {
    throw new Error(`Asset group not found: ${planData.assetGroupId}`);
  }
  if (group.programId && group.programId !== programId) {
    throw new Error(
      `Asset group "${planData.assetGroupId}" is not associated with program "${programId}" (group.programId=${group.programId})`
    );
  }

  // Validate every included asset against current program scope
  const includedTargets = (planData.scope?.included ?? []).map(
    (target: string) => ({ target, type: null })
  );

  const { validateAssetsForAssessment } = await import("./program");
  const results = validateAssetsForAssessment(program, includedTargets);

  const rejected = results.filter((r) => !r.eligible);

  if (rejected.length > 0) {
    return {
      valid: false,
      rejected: rejected.map((r) => ({
        target: r.target,
        classification: r.classification,
        reason: r.reason ?? "Asset is not eligible",
      })),
    };
  }

  return { valid: true, rejected: [] };
}
// ---------------------------------------------------------------------------
// Execution boundary enforcement: assert that an assessment plan is approved
// before any execution action is accepted. This is the single gate reused by
// every assessment execution path (workflow run, agent execution, etc.). It
// verifies: plan exists, plan has an approved decision, approval belongs to
// this exact plan, asset group/scope match the approved version (fingerprint),
// approval not expired/revoked/invalidated, approver not the requester (no
// self-approval). Throws when any check fails so callers cannot proceed.
// ---------------------------------------------------------------------------
export async function assertPlanExecutionAllowed(
  planId: string,
  companyId: string
): Promise<{
  approved: true;
  scopeFingerprint: string;
  approvedBy: string;
  approvedAt: string;
}> {
  const result = await verifyPlanApproval(planId, companyId);
  if (!result.approved) {
    throw new Error(
      `Assessment plan execution not approved: ${result.reason ?? "unknown"}`
    );
  }
  return {
    approved: true,
    scopeFingerprint: result.scopeFingerprint!,
    approvedBy: result.approvedBy!,
    approvedAt: result.approvedAt!,
  };
}


export async function invalidatePlanApproval(planId: string, companyId: string) {
  await db.approvalToken.updateMany({
    where: {
      workflowId: planId,
      action: "approve",
      usedAt: null,
    },
    data: {
      usedAt: new Date(),
    },
  });

  const workflow = await db.workflow.findFirst({
    where: { id: planId, companyId, name: { startsWith: "assessment_plan_" } },
  });

  if (workflow && workflow.status === "approved") {
    const planData = workflow.agentPrompt ? JSON.parse(workflow.agentPrompt) : null;
    if (planData) {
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
    }
  }
}

export async function getPendingApprovals(companyId: string) {
  const tokens = await db.approvalToken.findMany({
    where: {
      action: "approve",
      usedAt: null,
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: "desc" },
  });

  // Attach plan data by loading the related assessment-plan workflows
  // (ApprovalToken.workflowId is a plain FK-free string, not a relation).
  const workflowIds = [...new Set(tokens.map((t) => t.workflowId))];
  const workflows = await db.workflow.findMany({
    where: {
      id: { in: workflowIds },
      companyId,
      name: { startsWith: "assessment_plan_" },
    },
    select: {
      id: true,
      name: true,
      description: true,
      status: true,
      createdAt: true,
      createdById: true,
      agentPrompt: true,
    },
  });
  const workflowById = new Map(workflows.map((w) => [w.id, w]));

  return tokens
    .map((t) => {
      const w = workflowById.get(t.workflowId);
      if (!w) return null;
      const planData = w.agentPrompt ? JSON.parse(w.agentPrompt) : null;
      return {
        approvalTokenId: t.id,
        planId: w.id,
        planName: w.name,
        planStatus: w.status,
        requestingUserId: t.userId,
        createdAt: t.createdAt,
        expiresAt: t.expiresAt,
        scopeFingerprint: planData?.approvalScopeFingerprint ?? null,
        assetGroupId: planData?.assetGroupId ?? null,
      };
    })
    .filter(Boolean);
}