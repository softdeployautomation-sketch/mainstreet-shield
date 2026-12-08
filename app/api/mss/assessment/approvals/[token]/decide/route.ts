import { NextResponse } from "next/server";
import { getSession, requirePasswordUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { decidePlanApproval } from "@/lib/assessment/approval";

// POST /api/mss/assessment/approvals/[token]/decide — approver decides on a plan
export async function POST(
  req: Request,
  { params }: { params: { token: string } }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const pw = await requirePasswordUser(session);
  if (!pw.user || pw.needPassword) {
    return NextResponse.json({ error: "password required" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const { decision, comments } = body;

    if (!["approve", "reject"].includes(decision)) {
      return NextResponse.json({ error: "invalid_decision" }, { status: 400 });
    }

    const result = await decidePlanApproval(
      params.token,
      decision as "approve" | "reject",
      session.userId,
      comments ?? null
    );

    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "approval decision failed";
    const status = msg.includes("Self-approval") || msg.includes("already been used") || msg.includes("expired") || msg.includes("Invalid") || msg.includes("Insufficient permissions") ? 400 : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}

export const dynamic = "force-dynamic";