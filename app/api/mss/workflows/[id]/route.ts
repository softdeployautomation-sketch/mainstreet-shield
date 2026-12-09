import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { NextResponse } from "next/server";

// GET /api/mss/workflows/[id] — Workflow detail
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
    }

    const { id } = await params;

    const workflow = await db.workflow.findUnique({
      where: { id },
      include: {
        company: true,
        workflowTriggers: {
          orderBy: { nextRunAt: "asc" },
        },
        steps: {
          orderBy: { order: "asc" },
        },
        _count: {
          select: {
            workflowRuns: true,
          },
        },
      },
    });

    if (!workflow) {
      return NextResponse.json({ error: "workflow not found" }, { status: 404 });
    }

    // Check company boundary
    const userCompany = await db.company.findUnique({ where: { userId: session.userId } });
    const userCompanyId = userCompany?.id ?? null;

    if (!userCompanyId || (workflow.companyId && workflow.companyId !== userCompanyId)) {
      return NextResponse.json({ error: "access denied" }, { status: 403 });
    }

    return NextResponse.json(workflow);
  } catch (error) {
    return NextResponse.json({ error: "internal error" }, { status: 500 });
  }
}

// POST /api/mss/workflows/[id] — Update workflow
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
    }

    const { id } = await params;
    const { name, description, agent_prompt, status } = await req.json();

    const workflow = await db.workflow.findUnique({
      where: { id },
    });

    if (!workflow) {
      return NextResponse.json({ error: "workflow not found" }, { status: 404 });
    }

    // Check company boundary
    const userCompany = await db.company.findUnique({ where: { userId: session.userId } });
    const userCompanyId = userCompany?.id ?? null;

    if (!userCompanyId || (workflow.companyId && workflow.companyId !== userCompanyId)) {
      return NextResponse.json({ error: "access denied" }, { status: 403 });
    }

    // Phase 5G-2A.2 Remediation C: if updating an assessment_plan_* workflow's
    // agent_prompt, validate that all scope assets are eligible under the
    // associated program. This prevents direct workflow manipulation from
    // introducing ineligible assets into the assessment execution path.
    if (workflow.name.startsWith("assessment_plan_") && agent_prompt !== undefined) {
      let planData: any;
      try {
        planData = JSON.parse(agent_prompt);
      } catch {
        return NextResponse.json(
          { error: "invalid_agent_prompt: agent_prompt must be valid JSON" },
          { status: 400 }
        );
      }

      const programId = planData.programId;
      if (!programId) {
        return NextResponse.json(
          { error: "plan_has_no_program: assessment plan must specify a programId" },
          { status: 400 }
        );
      }

      const { getProgram, validateProgramScope } = await import("@/lib/assessment/program");
      const program = await getProgram(programId, userCompanyId);
      if (!program) {
        return NextResponse.json(
          { error: `program_not_found: ${programId}` },
          { status: 404 }
        );
      }

      // Verify program/asset-group relationship
      const group = await db.companyAssetGroup.findUnique({
        where: { id: planData.assetGroupId },
      });
      if (!group) {
        return NextResponse.json(
          { error: `asset_group_not_found: ${planData.assetGroupId}` },
          { status: 404 }
        );
      }
      if (group.programId && group.programId !== programId) {
        return NextResponse.json(
          {
            error: `asset_group_program_mismatch: asset group "${planData.assetGroupId}" is not associated with program "${programId}"`,
          },
          { status: 400 }
        );
      }

      // Validate every included asset against current program scope
      const includedTargets = (planData.scope?.included ?? []).map((target: string) => ({
        target,
        type: null,
      }));
      const scopeValidation = validateProgramScope(program, includedTargets);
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
    }

    const updated = await db.workflow.update({
      where: { id },
      data: {
        ...(name && { name }),
        ...(description !== undefined && { description }),
        ...(agent_prompt !== undefined && { agentPrompt: agent_prompt }),
        ...(status && { status }),
      },
      include: {
        company: true,
        workflowTriggers: {
          orderBy: { nextRunAt: "asc" },
        },
        steps: {
          orderBy: { order: "asc" },
        },
        _count: {
          select: {
            workflowRuns: true,
          },
        },
      },
    });

    return NextResponse.json(updated);
  } catch (error) {
    return NextResponse.json({ error: "internal error" }, { status: 500 });
  }
}