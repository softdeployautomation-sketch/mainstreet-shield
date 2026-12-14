import { NextResponse } from "next/server";

import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { pollRun } from "@/lib/browser-automation";

// GET /api/automation/runs/[id] — get a single run (optionally refresh via poll).
export async function GET(
  request: Request,
  { params }: { params: { id: string } },
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const run = await db.browserAutomationRun.findFirst({
    where: { id: params.id, userId: session.userId },
  });
  if (!run) {
    return NextResponse.json({ error: "run_not_found" }, { status: 404 });
  }

  const refresh = new URL(request.url).searchParams.get("refresh") === "1";
  if (refresh) {
    const poll = await pollRun(session.userId, params.id);
    if (!poll.ok) {
      return NextResponse.json({ error: poll.error }, { status: 400 });
    }
    return NextResponse.json({ ok: true, run: poll.run, codeNeeded: poll.codeNeeded, codeRequestId: poll.codeRequestId, notifyText: poll.notifyText });
  }

  return NextResponse.json({
    ok: true,
    run: {
      id: run.id,
      targetUrl: run.targetUrl,
      spacebreakerSlug: run.spacebreakerSlug,
      mode: run.mode,
      automationMode: run.automationMode,
      status: run.status,
      stage: run.stage,
      blockerType: run.blockerType ?? undefined,
      blockerDetail: run.blockerDetail ?? undefined,
      liveUrl: run.liveUrl ?? undefined,
      accountEmail: run.accountEmail,
      lastError: run.lastError ?? undefined,
      createdAt: run.createdAt.toISOString(),
      updatedAt: run.updatedAt.toISOString(),
    },
  });
}