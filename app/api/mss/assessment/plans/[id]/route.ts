import { NextResponse } from "next/server";
import { getSession, requirePasswordUser } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  getAssessmentPlan,
  updatePlanStatus,
} from "@/lib/assessment/planner";

// GET /api/mss/assessment/plans/[id] — retrieve a specific assessment plan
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

  const plan = await getAssessmentPlan(company.id, params.id);
  if (!plan) {
    return NextResponse.json({ error: "plan_not_found" }, { status: 404 });
  }

  return NextResponse.json({ plan });
}

// PATCH /api/mss/assessment/plans/[id] — update plan status (approve/reject)
export async function PATCH(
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
    const body = await req.json();
    const { status } = body;

    if (!["proposed", "approved", "rejected", "executed"].includes(status)) {
      return NextResponse.json(
        { error: "invalid_status" },
        { status: 400 }
      );
    }

    // Verify ownership
    const plan = await getAssessmentPlan(company.id, params.id);
    if (!plan) {
      return NextResponse.json({ error: "plan_not_found" }, { status: 404 });
    }

    await updatePlanStatus(company.id, params.id, status as any);

    return NextResponse.json({ ok: true, status });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "plan update failed";
    // updatePlanStatus intentionally blocks direct approved/rejected/executed
    // transitions; surface those as client errors rather than 500s.
    if (
      msg.includes("not allowed") ||
      msg.includes("Execution status is set") ||
      msg.includes("not approved")
    ) {
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export const dynamic = "force-dynamic";