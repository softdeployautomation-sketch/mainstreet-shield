import { NextResponse } from "next/server";

import { getSession } from "@/lib/auth";
import { cancelRun } from "@/lib/browser-automation";

// POST /api/automation/runs/[id]/cancel — cancel a running or queued run.
export async function POST(
  request: Request,
  { params }: { params: { id: string } },
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const result = await cancelRun({ userId: session.userId, runId: params.id });
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}