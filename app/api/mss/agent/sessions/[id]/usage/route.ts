import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { getClineSessionUsage } from "@/lib/clin/cline-session";

export const dynamic = "force-dynamic";

// GET /api/mss/agent/sessions/[id]/usage — token/context usage for a session.
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const { id: sessionId } = await params;

  const row = await db.mssAgentSession.findUnique({
    where: { id: sessionId },
    select: { userId: true },
  });
  if (!row || row.userId !== session.userId) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  try {
    const usage = await getClineSessionUsage(sessionId, session.userId);
    return NextResponse.json({ sessionId, ...usage });
  } catch {
    return NextResponse.json(
      { error: "Unable to load session usage." },
      { status: 500 },
    );
  }
}
