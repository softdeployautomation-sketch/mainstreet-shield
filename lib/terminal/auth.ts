import { getSession, requirePasswordUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { NextResponse } from "next/server";

export interface AuthedContext {
  userId: string;
  companyId: string | null;
}

/**
 * Full terminal auth chain per MSS_TERMINAL_API_CONTRACT.md v1:
 * 1. getSession() -> 401 unauthenticated
 * 2. requirePasswordUser(session) -> 403 password required
 * 3. Tier 3 or 5 only -> 403 tier_required
 * 4. Resolve user's companyId for company-boundary checks
 *
 * Returns AuthedContext on success, or a NextResponse error to return directly.
 */
export async function requireTerminalAuth(): Promise<AuthedContext | NextResponse> {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const pw = await requirePasswordUser(session);
  if (!pw.user || pw.needPassword) {
    return NextResponse.json({ error: "password required" }, { status: 403 });
  }

  if (session.tier !== "3" && session.tier !== "5") {
    return NextResponse.json({ error: "tier_required" }, { status: 403 });
  }

  const user = await db.user.findUnique({
    where: { id: session.userId },
    select: { company: { select: { id: true } } },
  });

  return {
    userId: session.userId,
    companyId: user?.company?.id ?? null,
  };
}