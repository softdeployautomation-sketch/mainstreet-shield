import { NextResponse } from "next/server";
import { getSession, requirePasswordUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { createProgram, listPrograms } from "@/lib/assessment/program";
import { z } from "zod";

const createProgramSchema = z.object({
  name: z.string().min(1, "Program name is required"),
  source: z.string().min(1, "Source is required"),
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

// GET /api/mss/programs — list programs for the user's company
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
    return NextResponse.json({ error: "company_not_found" }, { status: 404 });
  }

  const programs = await listPrograms(company.id);
  return NextResponse.json({ programs });
}

// POST /api/mss/programs — create a new program profile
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
    return NextResponse.json({ error: "company_not_found" }, { status: 404 });
  }

  try {
    const body = await req.json();
    const data = createProgramSchema.parse(body);

    const program = await createProgram({
      companyId: company.id,
      createdById: session.userId,
      name: data.name,
      source: data.source,
      policyVersion: data.policyVersion,
      eligibleAssets: data.eligibleAssets,
      excludedAssets: data.excludedAssets,
      restrictedAssets: data.restrictedAssets,
      permittedCategories: data.permittedCategories,
      unresolvedQuestions: data.unresolvedQuestions,
    });

    return NextResponse.json({ ok: true, program }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "program creation failed";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export const dynamic = "force-dynamic";
