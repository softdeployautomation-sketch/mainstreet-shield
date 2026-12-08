import { NextResponse } from "next/server";
import { getSession, requirePasswordUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { z } from "zod";
import {
  getAssessmentMemory,
  getAssessmentMemoryEdges,
} from "@/lib/assessment/memory";

const querySchema = z.object({
  type: z
    .enum([
      "general_knowledge",
      "reusable_playbook",
      "asset_specific_observation",
      "assessment_hypothesis",
      "verified_finding",
      "human_approved_lesson",
    ])
    .optional(),
  limit: z.coerce.number().min(1).max(100).default(50).optional(),
});

// GET /api/mss/assessment/memory — query assessment memory for the user's company
export async function GET(req: Request) {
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

  const { searchParams } = new URL(req.url);
  const parsed = querySchema.safeParse({
    type: searchParams.get("type") ?? undefined,
    limit: searchParams.get("limit") ?? undefined,
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.errors[0]?.message || "invalid query" },
      { status: 400 }
    );
  }

  const nodes = await getAssessmentMemory(company.id, {
    type: parsed.data.type,
    limit: parsed.data.limit,
  });

  const edges = await getAssessmentMemoryEdges(company.id);

  return NextResponse.json({
    nodes: nodes.map((n) => ({
      id: n.id,
      key: n.key,
      label: n.label,
      type: n.type,
      summary: n.summary,
      confidence: n.confidence,
      authority: n.authority,
      source: n.source,
      humanReviewed: n.authority === "human",
      createdAt: n.createdAt,
    })),
    edges: edges.map((e) => ({
      id: e.id,
      fromKey: e.fromKey,
      toKey: e.toKey,
      type: e.type,
      confidence: e.confidence,
      evidence: e.evidence,
      status: e.status,
      createdAt: e.createdAt,
    })),
  });
}

export const dynamic = "force-dynamic";