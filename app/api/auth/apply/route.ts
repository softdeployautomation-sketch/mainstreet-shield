import { NextResponse } from "next/server";
import { z } from "zod";

import { db } from "@/lib/db";
import { createRateLimiter } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

// Applications are public. Throttle per IP to prevent abuse.
const applyRateLimit = createRateLimiter(15 * 60 * 1000, 5);

const MIN_WHY = 20;
const MAX_WHY = 2000;
const MAX_NAME = 100;

const applySchema = z.object({
  email: z.string().trim().email("Enter a valid email address").max(254),
  name: z.string().trim().max(MAX_NAME).nullish(),
  why: z
    .string()
    .trim()
    .min(MIN_WHY, `Please write at least ${MIN_WHY} characters`)
    .max(MAX_WHY, `Please keep it under ${MAX_WHY} characters`),
});

// POST /api/auth/apply — public application intake.
// Records a PendingSignup for admin review. Never creates a User, never sets a
// referral, and never issues a session/cookie.
export async function POST(req: Request) {
  try {
    const rate = applyRateLimit(req, "auth:apply");
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many applications. Try again later." },
        { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } },
      );
    }

    const contentType = req.headers.get("content-type") ?? "";
    let raw: unknown;
    if (contentType.includes("application/json")) {
      raw = await req.json().catch(() => null);
    } else {
      const formData = await req.formData();
      raw = {
        email: (formData.get("email") ?? "").toString(),
        name: (formData.get("name") ?? "").toString() || null,
        why: (formData.get("why") ?? "").toString(),
      };
    }

    const parsed = applySchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.errors[0]?.message || "Invalid application." },
        { status: 400 },
      );
    }

    const email = parsed.data.email;
    const name = parsed.data.name?.trim() || null;
    const why = parsed.data.why;

    const existingUser = await db.user.findUnique({ where: { email } });
    if (existingUser) {
      return NextResponse.json(
        {
          error:
            "An account already exists for this email. Please sign in instead.",
        },
        { status: 409 },
      );
    }

    await db.pendingSignup.upsert({
      where: { email },
      create: {
        email,
        name,
        why,
        status: "pending",
      },
      update: {
        name,
        why,
        status: "pending",
        reviewedBy: null,
        reviewedAt: null,
        adminNote: null,
      },
    });

    return NextResponse.json({ ok: true }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "application failed" }, { status: 500 });
  }
}
