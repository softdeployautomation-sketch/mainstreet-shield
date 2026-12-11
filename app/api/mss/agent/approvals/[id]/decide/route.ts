import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { createRateLimiter } from "@/lib/rate-limit";
import { withClineSessionLock, sendClineMessage } from "@/lib/clin/cline-session";

const decideRateLimit = createRateLimiter(60 * 1000, 20); // 20/IP/min

// POST /api/mss/agent/approvals/[id]/decide — approve or deny a pending agent
// approval request, then resume the exact chat session on approve.
//
// Body: { decision: "approve" | "deny", note?: string }
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const ipCheck = decideRateLimit(req, "approvals-decide");
  if (!ipCheck.allowed) {
    return NextResponse.json(
      { error: "Too many requests. Try again later." },
      { status: 429, headers: { "Retry-After": String(ipCheck.retryAfterSeconds) } },
    );
  }

  const { id: notificationId } = await params;

  let body: { decision?: string; note?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }

  if (body.decision !== "approve" && body.decision !== "deny") {
    return NextResponse.json({ error: "decision must be 'approve' or 'deny'" }, { status: 400 });
  }

  // Load the notification (owner-scoped).
  const notification = await db.notification.findUnique({
    where: { id: notificationId },
    select: {
      id: true,
      userId: true,
      type: true,
      status: true,
      readAt: true,
      metadata: true,
    },
  });
  if (!notification) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  if (notification.userId !== session.userId) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  if (notification.type !== "agent_approval_required") {
    return NextResponse.json({ error: "not an agent approval" }, { status: 400 });
  }

  const metadata = (notification.metadata ?? {}) as Record<string, unknown>;
  const sessionId = metadata.sessionId as string | undefined;

  // Idempotent: already decided.
  if (notification.status === "read" && notification.readAt) {
    return NextResponse.json({ ok: true, alreadyDecided: true, id: notificationId });
  }

  const decision = body.decision;

  // Atomically claim the pending notification so two concurrent approvals
  // cannot both resume the same session.
  const claim = await db.notification.updateMany({
    where: { id: notificationId, userId: session.userId, status: "pending" },
    data: { status: "processing" },
  });
  if (claim.count === 0) {
    return NextResponse.json({ ok: true, alreadyDecided: true, id: notificationId });
  }

  // Release the claim back to pending so the operator can retry.
  const release = async () => {
    await db.notification
      .updateMany({
        where: { id: notificationId, status: "processing" },
        data: { status: "pending" },
      })
      .catch(() => {
        // best effort
      });
  };

  if (decision === "deny") {
    await db.notification.update({
      where: { id: notificationId },
      data: { status: "read", readAt: new Date() },
    });
    return NextResponse.json({ ok: true, decision: "deny", id: notificationId, resumed: false });
  }

  // Approve: resume the exact session server-side under the session lock.
  if (!sessionId) {
    await release();
    return NextResponse.json({ error: "no session in notification" }, { status: 400 });
  }
  const mssSession = await db.mssAgentSession.findUnique({
    where: { id: sessionId },
    select: { id: true, userId: true, status: true },
  });
  if (!mssSession || mssSession.userId !== session.userId) {
    await release();
    return NextResponse.json({ error: "session unavailable" }, { status: 404 });
  }

  let result: Awaited<ReturnType<typeof sendClineMessage>>;
  try {
    result = await withClineSessionLock(sessionId, () => {
      const prompt = `OPERATOR APPROVED the pending action: ${metadata.action ?? "this action"}. Proceed now within scope.${body.note ? ` Note from operator: ${body.note}` : ""}`;
      return sendClineMessage({
        sessionId,
        userId: session.userId,
        prompt,
      });
    });
  } catch {
    // Leave the notification pending so the operator can retry.
    await release();
    return NextResponse.json(
      { ok: false, error: "session_unavailable" },
      { status: 503 },
    );
  }

  if (!result || result.status === "failed") {
    await release();
    return NextResponse.json(
      { ok: false, error: "session_unavailable" },
      { status: 503 },
    );
  }

  // Mark the notification read only after the session actually resumed.
  await db.notification.update({
    where: { id: notificationId },
    data: { status: "read", readAt: new Date() },
  });

  return NextResponse.json({ ok: true, decision: "approve", id: notificationId, resumed: true });
}
