import { NextResponse } from "next/server";
import { getSession, requirePasswordUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { recalculateNextAction } from "@/lib/assessment/orchestrator";
import { getProgram } from "@/lib/assessment/program";

// POST /api/mss/programs/[id]/next-action/recalculate — recalculate next action after new evidence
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

  const program = await getProgram(params.id, company.id);
  if (!program) {
    return NextResponse.json({ error: "program_not_found" }, { status: 404 });
  }

  try {
    const body = await req.json();
    const { planId } = body;

    if (!planId) {
      return NextResponse.json({ error: "planId is required" }, { status: 400 });
    }

    const nextAction = await recalculateNextAction(
      company.id,
      params.id,
      planId
    );

    return NextResponse.json({ ok: true, nextAction });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "recalculation failed";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export const dynamic = "force-dynamic";
