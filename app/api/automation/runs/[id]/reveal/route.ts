import { NextResponse } from "next/server";
import { z } from "zod";

import { decryptSecret } from "@/lib/crypto";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";

// POST /api/automation/runs/[id]/reveal — authenticated, owner-only, returns
// the decrypted password once. Audits the reveal.
export async function POST(
  request: Request,
  { params }: { params: { id: string } },
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let parsed;
  try {
    parsed = z.object({}).parse(await request.json().catch(() => ({})));
  } catch (e) {
    const msg = e instanceof z.ZodError ? e.errors[0]?.message : "Invalid request body";
    return NextResponse.json({ error: msg }, { status: 400 });
  }

  const run = await db.browserAutomationRun.findFirst({
    where: { id: params.id, userId: session.userId },
  });
  if (!run) {
    return NextResponse.json({ error: "run_not_found" }, { status: 404 });
  }

  if (!run.passwordEnc) {
    return NextResponse.json({ error: "no_password_stored" }, { status: 404 });
  }

  // Audit: record the reveal in lastError (safe, no password).
  await db.browserAutomationRun.update({
    where: { id: params.id },
    data: { lastError: "password_revealed_at:" + new Date().toISOString() },
  });

  let password: string;
  try {
    password = decryptSecret(run.passwordEnc);
  } catch {
    return NextResponse.json({ error: "decrypt_failed" }, { status: 500 });
  }

  return NextResponse.json({ ok: true, password });
}