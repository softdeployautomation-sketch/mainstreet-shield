import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";

import { tickActiveRuns } from "@/lib/browser-automation";

// POST /api/automation/sweep — scheduler-protected sweep that advances all
// active browser automation runs and expires code requests.
// Auth: Bearer <SCHEDULER_TOKEN> (same pattern as /api/notify/fallback-sweep).
export async function POST(request: Request) {
  const expected = process.env.SCHEDULER_TOKEN;
  if (!expected) {
    return NextResponse.json({ error: "sweep_not_configured" }, { status: 503 });
  }
  const header = request.headers.get("authorization") ?? "";
  if (!header.startsWith("Bearer ")) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }
  const supplied = header.slice("Bearer ".length);
  if (
    supplied.length !== expected.length ||
    !timingSafeEqual(Buffer.from(expected), Buffer.from(supplied))
  ) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const { userId } = await request.json().catch(() => ({})) as { userId?: string };

  const result = await tickActiveRuns(userId);
  return NextResponse.json({ ok: true, ...result });
}