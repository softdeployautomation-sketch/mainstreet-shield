import { NextResponse } from "next/server";
import { getSession, requirePasswordUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { requestPlanApproval, computeScopeFingerprint } from "@/lib/assessment/approval";
import { getAssessmentPlan } from "@/lib/assessment/planner";
import { getProgram, validateProgramScope } from "@/lib/assessment/program";

// POST /api/mss/assessment/plans/[id]/approve-request — request human approval for a plan
export async function POST(
  req: Request,
  { params }: { params: { id: string } }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const pw = await requirePasswordUser(session);
  if (!pw.user || pw.needPassword) {
    return NextResponse.json({ error: "password required" }, { status: 403 });
  }

  const company = await db.company.findUnique({
    where: { userId: session.userId },
  });
  if (!company) {
    return NextResponse.json({ error: "company_not_found" }, { status: 404 });
  }

  try {
    const plan = await getAssessmentPlan(company.id, params.id);
    if (!plan) {
      return NextResponse.json({ error: "plan_not_found" }, { status: 404 });
    }

    // Only plans in "proposed" status can request approval
    if (plan.status !== "proposed") {
      return NextResponse.json(
        { error: `plan_not_proposed: current status is "${plan.status}"` },
        { status: 400 }
      );
    }

    // Phase 5G-2A.2 Remediation B: validate program scope before issuing an
    // approval token. Reject any plan containing an ineligible asset.
    const programId = (plan as any).programId;
    if (!programId) {
      return NextResponse.json(
        { error: "plan_has_no_program: cannot validate scope without a program association" },
        { status: 400 }
      );
    }

    const program = await getProgram(programId, company.id);
    if (!program) {
      return NextResponse.json(
        { error: `program_not_found: ${programId}` },
        { status: 404 }
      );
    }

    // Verify program/asset-group relationship
    const group = await db.companyAssetGroup.findUnique({
      where: { id: plan.assetGroupId },
    });
    if (!group) {
      return NextResponse.json(
        { error: `asset_group_not_found: ${plan.assetGroupId}` },
        { status: 404 }
      );
    }
    if (group.programId && group.programId !== programId) {
      return NextResponse.json(
        {
          error: `asset_group_program_mismatch: asset group "${plan.assetGroupId}" is not associated with program "${programId}"`,
        },
        { status: 400 }
      );
    }

    // Validate every included asset against current program scope
    const scopeValidation = validateProgramScope(
      program,
      plan.scope.included.map((target: string) => ({ target, type: null }))
    );
    if (!scopeValidation.allEligible) {
      const rejected = scopeValidation.rejected
        .map((r) => `${r.target}: ${r.reason}`)
        .join("; ");
      return NextResponse.json(
        {
          error: `plan_scope_invalid: ${rejected}`,
        },
        { status: 400 }
      );
    }

    // Compute scope fingerprint
    const scopeFingerprint = computeScopeFingerprint({
      assetGroupId: plan.assetGroupId,
      scopeIncluded: plan.scope.included,
      scopeExcluded: plan.scope.excluded,
      selectedPlaybookIds: plan.selectedPlaybooks.map((p) => p.playbookId),
      relevantModules: plan.relevantModules,
      assessmentObjective: plan.assessmentObjective,
    });

    const result = await requestPlanApproval({
      planId: plan.planId,
      companyId: company.id,
      workflowId: plan.planId,
      assetGroupId: plan.assetGroupId,
      scopeFingerprint,
      requestingUserId: session.userId,
    });

    return NextResponse.json({
      ok: true,
      approvalTokenId: result.approvalTokenId,
      expiresAt: result.expiresAt,
      message: "Approval requested. Awaiting human decision.",
    }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "approval request failed";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export const dynamic = "force-dynamic";