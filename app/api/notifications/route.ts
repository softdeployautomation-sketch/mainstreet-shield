import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { createRateLimiter } from "@/lib/rate-limit";

const notificationsRateLimit = createRateLimiter(60 * 1000, 30); // 30/IP/min

// GET /api/notifications?status=pending|all — owner-scoped notification list.
// Returns { items, pendingCount } where pendingCount counts pending
// agent_approval_required / workflow_approval notifications for the user.
export async function GET(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const ipCheck = notificationsRateLimit(req, "notifications-list");
  if (!ipCheck.allowed) {
    return NextResponse.json(
      { error: "Too many requests. Try again later." },
      { status: 429, headers: { "Retry-After": String(ipCheck.retryAfterSeconds) } },
    );
  }

  const { searchParams } = new URL(req.url);
  const statusFilter = searchParams.get("status"); // "pending" | "all" | undefined

  const where: Record<string, unknown> = { userId: session.userId };
  if (statusFilter === "pending") {
    where.status = "pending";
  }

  const [items, pendingCount] = await Promise.all([
    db.notification.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 50,
      select: {
        id: true,
        type: true,
        channel: true,
        status: true,
        subject: true,
        body: true,
        metadata: true,
        sentAt: true,
        failedAt: true,
        error: true,
        readAt: true,
        createdAt: true,
      },
    }),
    db.notification.count({
      where: {
        userId: session.userId,
        status: "pending",
        type: { in: ["agent_approval_required", "workflow_approval"] },
      },
    }),
  ]);

  return NextResponse.json({ items, pendingCount });
}
