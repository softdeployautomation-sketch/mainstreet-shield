import { NextResponse } from "next/server";
import { getSession, requirePasswordUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { z } from "zod";
import {
  createAssessmentPlan,
  saveAssessmentPlan,
  listAssessmentPlans,
} from "@/lib/assessment/planner";

const createPlanSchema = z.object({
  groupId: z.string().min(1, "Group ID is required"),
  objective: z.string().optional(),
});

// GET /api/mss/assessment/plans — list assessment plans for the user's company
export async function GET() {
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
    return NextResponse.json(
      { error: "company_not_found" },
      { status: 404 }
    );
  }

  const plans = await listAssessmentPlans(company.id);
  return NextResponse.json({ plans });
}

// POST /api/mss/assessment/plans — create a new assessment plan for an asset group
export async function POST(req: Request) {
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
    return NextResponse.json(
      { error: "company_not_found" },
      { status: 404 }
    );
  }

  try {
    const body = await req.json();
    const data = createPlanSchema.parse(body);

    // Verify the group belongs to this company
    const group = await db.companyAssetGroup.findFirst({
      where: { id: data.groupId, companyId: company.id },
    });
    if (!group) {
      return NextResponse.json(
        { error: "group_not_found_or_forbidden" },
        { status: 403 }
      );
    }

    // Create the assessment plan
    const plan = await createAssessmentPlan({
      companyId: company.id,
      groupId: data.groupId,
      objective: data.objective,
    });

    // Save the plan as a reusable workflow record
    const planId = await saveAssessmentPlan(
      company.id,
      plan,
      session.userId
    );

    return NextResponse.json(
      { ok: true, planId, plan },
      { status: 201 }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "plan creation failed";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export const dynamic = "force-dynamic";