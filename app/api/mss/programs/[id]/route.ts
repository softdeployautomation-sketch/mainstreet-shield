import { NextResponse } from "next/server";
import { getSession, requirePasswordUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getProgram, updateProgram } from "@/lib/assessment/program";
import { z } from "zod";

const updateProgramSchema = z.object({
  name: z.string().min(1).optional(),
  source: z.string().min(1).optional(),
  policyVersion: z.string().optional(),
  eligibleAssets: z.array(z.object({
    target: z.string(),
    type: z.string().optional(),
    source: z.string(),
    evidence: z.string().optional(),
  })).optional(),
  excludedAssets: z.array(z.object({
    target: z.string(),
    reason: z.string(),
    source: z.string(),
  })).optional(),
  restrictedAssets: z.array(z.object({
    target: z.string(),
    restriction: z.string(),
    reason: z.string(),
    source: z.string(),
  })).optional(),
  permittedCategories: z.array(z.string()).optional(),
  unresolvedQuestions: z.array(z.object({
    question: z.string(),
    source: z.string(),
    priority: z.string(),
  })).optional(),
});

// GET /api/mss/programs/[id] — get a specific program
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

  const program = await getProgram(params.id, company.id);
  if (!program) {
    return NextResponse.json({ error: "program_not_found" }, { status: 404 });
  }

  return NextResponse.json({ program });
}

// PATCH /api/mss/programs/[id] — update a program profile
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
    const data = updateProgramSchema.parse(body);

    const program = await updateProgram(params.id, company.id, data);
    return NextResponse.json({ ok: true, program });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "program update failed";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export const dynamic = "force-dynamic";
