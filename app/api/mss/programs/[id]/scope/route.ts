import { NextResponse } from "next/server";
import { getSession, requirePasswordUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getProgram, getProgramScope, isAssetEligible, isAssetRestricted, getAssetRestriction } from "@/lib/assessment/program";

// GET /api/mss/programs/[id]/scope — get scope classification for a program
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

  const scope = getProgramScope(program);

  return NextResponse.json({
    programId: program.id,
    programName: program.name,
    scope,
  });
}

// GET /api/mss/programs/[id]/scope/check?target=... — check if an asset is eligible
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
    const { target } = body;

    if (!target || typeof target !== "string") {
      return NextResponse.json({ error: "target is required" }, { status: 400 });
    }

    const eligible = isAssetEligible(program, target);
    const restricted = isAssetRestricted(program, target);
    const restriction = restricted ? getAssetRestriction(program, target) : null;

    return NextResponse.json({
      target,
      eligible,
      restricted,
      restriction,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "scope check failed";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export const dynamic = "force-dynamic";
