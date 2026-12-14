import { NextResponse } from "next/server";
import { z } from "zod";

import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";

const schema = z.object({
  browserAutomationMode: z.enum(["off", "assisted", "full"]).optional(),
  browserAutomationMailbox: z.string().email().optional().nullable(),
});

// GET /api/settings/automation — return automation mode, mailbox, Telegram status.
export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const settings = await db.userSettings.findUnique({
    where: { userId: session.userId },
  });

  return NextResponse.json({
    ok: true,
    browserAutomationMode: (settings?.browserAutomationMode as string) ?? "assisted",
    browserAutomationMailbox: settings?.browserAutomationMailbox ?? null,
  });
}

// PATCH /api/settings/automation — update mode + mailbox.
export async function PATCH(request: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let parsed;
  try {
    parsed = schema.parse(await request.json());
  } catch (e) {
    const msg = e instanceof z.ZodError ? e.errors[0]?.message : "Invalid request body";
    return NextResponse.json({ error: msg }, { status: 400 });
  }

  const data: Record<string, unknown> = {};
  if (parsed.browserAutomationMode !== undefined) {
    data.browserAutomationMode = parsed.browserAutomationMode;
  }
  if (parsed.browserAutomationMailbox !== undefined) {
    data.browserAutomationMailbox = parsed.browserAutomationMailbox;
  }

  const updated = await db.userSettings.upsert({
    where: { userId: session.userId },
    update: data,
    create: {
      userId: session.userId,
      ...data,
    },
    select: {
      browserAutomationMode: true,
      browserAutomationMailbox: true,
    },
  });

  return NextResponse.json({
    ok: true,
    browserAutomationMode: updated.browserAutomationMode,
    browserAutomationMailbox: updated.browserAutomationMailbox ?? null,
  });
}