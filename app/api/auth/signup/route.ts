import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { createSession, hashPassword } from "@/lib/auth";
import { getSessionSecret } from "@/lib/session-secret";
import {
  validateReferral,
  attributeReferral,
  getUserReferralLink,
  getInviteByCode,
  claimReferralCode,
} from "@/lib/referral";
import { createRateLimiter } from "@/lib/rate-limit";

const signupRateLimit = createRateLimiter(15 * 60 * 1000, 3);

export async function POST(req: Request) {
  try {
    let email: string | null = null;
    let name: string | null = null;
    let why: string | null = null;
    let password: string | null = null;
    let referralCode: string | null = null;

    const contentType = req.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      const body = await req.json();
      email = body.email ?? null;
      name = body.name ?? null;
      why = body.why ?? null;
      password = body.password ?? null;
      referralCode = body.referralCode ?? null;
    } else {
      const formData = await req.formData();
      email = (formData.get("email") ?? "").toString() || null;
      name = (formData.get("name") ?? "").toString() || null;
      password = (formData.get("password") ?? "").toString() || null;
      referralCode = (formData.get("referralCode") ?? "").toString() || null;
    }

    const ipCheck = signupRateLimit(req, "signup");
    if (!ipCheck.allowed) {
      return NextResponse.json(
        { error: "Too many signup attempts. Try again later." },
        { status: 429, headers: { "Retry-After": String(ipCheck.retryAfterSeconds) } }
      );
    }

    if (!referralCode) {
      const cookieStore = await cookies();
      referralCode = cookieStore.get("sw_ref")?.value ?? null;
    }

    if (!email || !why) {
      return NextResponse.json({ error: "email and why are required" }, { status: 400 });
    }

    if (!password || password.length < 12) {
      return NextResponse.json(
        { error: "Password must be at least 12 characters" },
        { status: 400 },
      );
    }

    const existingUser = await db.user.findUnique({ where: { email } });
    if (existingUser) {
      return NextResponse.json({ error: "An account already exists for this email" }, { status: 409 });
    }

    // --- REFERRAL / INVITE GATE (must pass before any user row is created) ---
    if (!referralCode) {
      return NextResponse.json(
        { error: "An invite or referral link is required to create an account." },
        { status: 403 },
      );
    }

    let referredLink: { id: string; code: string } | null = null;
    let invite: {
      id: string;
      token: string;
      email: string | null;
      createdBy: string;
    } | null = null;
    // Third shape accepted by hasAccessGate: a pending legacy Referral row
    // (minted by POST /api/admin/referrals with no SignupInvite twin). The page
    // gate already accepts it, so the API must too — otherwise a code passes
    // /signup and then 400s on submit (verification finding F1).
    let legacyReferrerId: string | null = null;

    referredLink = await validateReferral(referralCode);
    if (!referredLink) {
      invite = await getInviteByCode(referralCode);
    }
    if (!referredLink && !invite) {
      const legacy = await db.referral.findUnique({
        where: { code: referralCode },
        select: { id: true, status: true, referrerId: true },
      });
      if (legacy && legacy.status === "pending") legacyReferrerId = legacy.referrerId;
    }
    if (!referredLink && !invite && !legacyReferrerId) {
      return NextResponse.json(
        { error: "Invalid or already used referral code" },
        { status: 400 },
      );
    }

    // Model C invite checks: already-used handled by getInviteByCode; email match when set.
    if (invite && invite.email && invite.email.toLowerCase() !== email.toLowerCase()) {
      return NextResponse.json(
        { error: "This invite is for a different email address" },
        { status: 403 },
      );
    }

    // Resolve referrer BEFORE creating the user so referredBy is set atomically.
    let referrerCode: string | null = null;
    let referrerLinkId: string | null = null;

    // Create the user with referredBy set atomically (no orphan window).
    const user = await db.user.create({
      data: {
        email,
        name: name ?? null,
        role: "user",
        tier: "1",
        password: await hashPassword(password),
        ...(referrerCode ? { referredBy: referrerCode } : {}),
        ...(referrerLinkId ? { referredByLinkId: referrerLinkId } : {}),
      },
    });

    // Now that we have the real user id, finalize referral claims.
    if (referredLink) {
      await claimReferralCode(referralCode, user.id);
    } else if (invite) {
      await db.signupInvite.updateMany({
        where: { token: referralCode, usedById: "" },
        data: { usedById: user.id },
      });
      await claimReferralCode(referralCode, user.id);
    } else if (legacyReferrerId && legacyReferrerId !== "") {
      await claimReferralCode(referralCode, user.id);
    }

    // Attribute via Referral model (authoritative record) — errors are NOT swallowed.
    if (referrerCode && referrerLinkId) {
      await attributeReferral({
        userId: user.id,
        linkId: referrerLinkId,
        referrerCode,
        referrerEmail: "",
      });
    }

    // Every new user gets their own shareable link.
    const ownLink = await getUserReferralLink(user.id).catch(() => null);

    // PendingSignup created as PENDING — requires admin approval before login.
    await db.pendingSignup.upsert({
      where: { email },
      create: {
        email,
        name: name ?? null,
        why,
        status: "pending",
        referralCode: referralCode ?? null,
        reviewedBy: null,
        reviewedAt: null,
      },
      update: {
        name: name ?? null,
        why,
        status: "pending",
        referralCode: referralCode ?? null,
        reviewedBy: null,
        reviewedAt: null,
      },
    });

    // No auto-session on signup — user must wait for admin approval, then login.
    const redirectTo = referralCode ? `/settings?ref=${encodeURIComponent(referralCode)}` : "/settings";
    return NextResponse.json(
      {
        ok: true,
        userId: user.id,
        tier: user.tier,
        referralLink: ownLink ? `/r/${ownLink.code}` : null,
        redirectTo,
        message: "Account created. Pending admin approval — you will be notified when you can sign in.",
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("Signup error:", err);
    return NextResponse.json({ error: "signup failed" }, { status: 500 });
  }
}

export async function GET() {
  const cookieStore = await cookies();
  const token = cookieStore.get("shield-session")?.value;
  if (!token) {
    return NextResponse.json({ error: "not authenticated" }, { status: 401 });
  }
  try {
    const { jwtVerify } = await import("jose");
    const { payload } = await jwtVerify(token, getSessionSecret());
    return NextResponse.json({
      userId: payload.userId as string,
      email: payload.email as string,
      tier: payload.tier as string,
      role: payload.role as string,
    });
  } catch {
    return NextResponse.json({ error: "invalid session" }, { status: 401 });
  }
}
