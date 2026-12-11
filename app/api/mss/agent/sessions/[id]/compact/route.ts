import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { compactClineSession } from "@/lib/clin/cline-session";

export const dynamic = "force-dynamic";

// POST /api/mss/agent/sessions/[id]/compact — manually compact the session's
// working context. The canonical transcript is preserved; compaction is stored
// as a sidecar state that the SDK applies on the next turn.
export async function POST(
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

  const result = await compactClineSession(sessionId, session.userId);
  if (!result.compacted) {
    const status =
      result.error === "cline_disconnected" ||
      result.error === "cline_auth_failed"
        ? 401
        : result.error === "session_cross_user_attachment"
          ? 403
          : result.error === "transcript_changed"
            ? 409
            : 422;
    return NextResponse.json(
      { error: result.error ?? "compaction_failed" },
      { status },
    );
  }

  return NextResponse.json({ sessionId, compacted: true });
}
