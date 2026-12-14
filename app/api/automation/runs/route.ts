import { NextResponse } from "next/server";
import { z } from "zod";

import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { buildAccountProfile, startRun } from "@/lib/browser-automation";

// POST /api/automation/runs — start a new browser automation run.
// Body: { email, targetUrl, spacebreakerSlug, mode ("login"|"signup"), account?, authorizationRef? }
export async function POST(request: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let parsed;
  try {
    parsed = z
      .object({
        email: z.string().email(),
        targetUrl: z.string().url(),
        spacebreakerSlug: z.string().min(1),
        mode: z.enum(["login", "signup"]),
        account: z
          .object({
            firstName: z.string().optional(),
            lastName: z.string().optional(),
            username: z.string().optional(),
            fullName: z.string().optional(),
            birthMonth: z.string().optional(),
            birthDay: z.string().optional(),
            birthYear: z.string().optional(),
            gender: z.string().optional(),
          })
          .optional(),
        authorizationRef: z.string().optional(),
      })
      .parse(await request.json());
  } catch (e) {
    const msg = e instanceof z.ZodError ? e.errors[0]?.message : "Invalid request body";
    return NextResponse.json({ error: msg }, { status: 400 });
  }

  // For signup, authorization_ref is required.
  if (parsed.mode === "signup" && !parsed.authorizationRef) {
    return NextResponse.json({ error: "authorization_ref_required_for_signup" }, { status: 400 });
  }

  const settings = await db.userSettings.findUnique({
    where: { userId: session.userId },
  });
  const automationMode = (settings?.browserAutomationMode as string) ?? "assisted";

  const account = parsed.account
    ? {
        ...buildAccountProfile(parsed.email),
        ...parsed.account,
        email: parsed.email,
      }
    : undefined;

  const result = await startRun({
    userId: session.userId,
    email: parsed.email,
    targetUrl: parsed.targetUrl,
    spacebreakerSlug: parsed.spacebreakerSlug,
    mode: parsed.mode,
    automationMode: automationMode as "off" | "assisted" | "full",
    account,
    authorizationRef: parsed.authorizationRef ?? undefined,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }

  return NextResponse.json({
    ok: true,
    runId: result.runId,
    status: result.status,
    liveUrl: result.liveUrl,
    stage: result.stage,
  });
}

// GET /api/automation/runs — list the user's browser automation runs.
export async function GET(request: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const runs = await db.browserAutomationRun.findMany({
    where: { userId: session.userId },
    orderBy: { updatedAt: "desc" },
    take: 50,
  });

  return NextResponse.json({
    ok: true,
    runs: runs.map((r) => ({
      id: r.id,
      targetUrl: r.targetUrl,
      spacebreakerSlug: r.spacebreakerSlug,
      mode: r.mode,
      automationMode: r.automationMode,
      status: r.status,
      stage: r.stage,
      blockerType: r.blockerType ?? undefined,
      blockerDetail: r.blockerDetail ?? undefined,
      liveUrl: r.liveUrl ?? undefined,
      accountEmail: r.accountEmail,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    })),
  });
}