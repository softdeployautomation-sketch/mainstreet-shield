import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { createRateLimiter } from "@/lib/rate-limit";

const notificationsReadRateLimit = createRateLimiter(60 * 1000, 30); // 30/IP/min

// POST /api/notifications/[id]/read — mark a notification read (owner-scoped, idempotent).
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const ipCheck = notificationsReadRateLimit(req, "notifications-read");
  if (!ipCheck.allowed) {
    return NextResponse.json(
      { error: "Too many requests. Try again later." },
      { status: 429, headers: { "Retry-After": String(ipCheck.retryAfterSeconds) } },
    );
  }

  const { id } = await params;

  const notification = await db.notification.findUnique({
    where: { id },
    select: { id: true, userId: true, status: true, readAt: true },
  });
  if (!notification) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  if (notification.userId !== session.userId) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  // Idempotent: already read
  if (notification.status === "read" && notification.readAt) {
    return NextResponse.json({ ok: true, alreadyRead: true });
  }

  await db.notification.update({
    where: { id },
    data: { status: "read", readAt: new Date() },
  });

  return NextResponse.json({ ok: true });
}
