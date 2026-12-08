import { NextResponse } from "next/server";
import { getSession, requirePasswordUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { createOrchestratedPlan } from "@/lib/assessment/orchestrator";
import { z } from "zod";

const createPlanSchema = z.object({
  groupId: z.string().min(1, "Asset group ID is required"),
  objective: z.string().optional(),
});

// POST /api/mss/programs/[id]/plan — create an orchestrated assessment plan from a program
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
    const body = await req.json();
    const data = createPlanSchema.parse(body);

    // Verify the group belongs to this company
    const group = await db.companyAssetGroup.findFirst({
      where: { id: data.groupId, companyId: company.id },
    });
    if (!group) {
      return NextResponse.json({ error: "group_not_found_or_forbidden" }, { status: 403 });
    }

    const result = await createOrchestratedPlan(
      company.id,
      params.id,
      data.groupId,
      session.userId,
      data.objective
    );

    return NextResponse.json({ ok: true, plan: result }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "plan creation failed";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export const dynamic = "force-dynamic";
