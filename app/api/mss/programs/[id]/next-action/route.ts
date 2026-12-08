import { NextResponse } from "next/server";
import { getSession, requirePasswordUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { calculateNextAction, getProgramScope } from "@/lib/assessment/orchestrator";
import { getProgram } from "@/lib/assessment/program";

// GET /api/mss/programs/[id]/next-action — get the recommended next action for a plan
export async function GET(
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

  const { planId } = (await req.json()) ?? {};
  // planId is optional — if not provided, use the latest ProgramAssessment for this program
  let targetPlanId: string | null = planId ?? null;

  if (!targetPlanId) {
    const pa = await db.programAssessment.findFirst({
      where: { programId: params.id },
      orderBy: { updatedAt: "desc" },
    });
    targetPlanId = pa?.planId ?? null;
  }

  if (!targetPlanId) {
    return NextResponse.json({ error: "no_assessment_plan_found" }, { status: 404 });
  }

  const program = await getProgram(params.id, company.id);
  if (!program) {
    return NextResponse.json({ error: "program_not_found" }, { status: 404 });
  }

  const scope = getProgramScope(program);

  // Build recommendations from the plan's selected playbooks
  const { listPlaybooks, getPlaybook } = await import("@/lib/assessment/playbooks");
  const { reviewPreviousResults, buildRecommendations } = await import("@/lib/assessment/orchestrator");

  const playbookSelections: any[] = [];
  // We need the plan data - get it from the workflow
  const plan = await db.workflow.findFirst({
    where: { id: targetPlanId, companyId: company.id },
  });
  if (plan && plan.agentPrompt) {
    const planData = JSON.parse(plan.agentPrompt);
    for (const sel of (planData.selectedPlaybooks ?? [])) {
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
  }

  const previousResults = await reviewPreviousResults(company.id, "");
  const recommendations = buildRecommendations(
    playbookSelections,
    previousResults,
    scope
  );

  const nextAction = await calculateNextAction(
    company.id,
    params.id,
    targetPlanId,
    recommendations,
    scope
  );

  return NextResponse.json({ ok: true, nextAction });
}

export const dynamic = "force-dynamic";
