import { NextResponse } from "next/server";
import { createRateLimiter } from "@/lib/rate-limit";
import { requireTerminalAuth } from "@/lib/terminal/auth";
import { getTerminalService } from "@/lib/terminal/singleton";
import { TerminalError } from "@/lib/terminal/service";
import { z } from "zod";

export const dynamic = "force-dynamic";

const terminalsIpLimiter = createRateLimiter(60 * 1000, 120); // 120/min per IP

const resizeSchema = z.object({
  cols: z.number().int().min(20).max(300),
  rows: z.number().int().min(5).max(100),
});

function checkOwnership(
  svc: ReturnType<typeof getTerminalService>,
  id: string,
  userId: string,
  companyId: string | null
) {
  const terminal = svc.getOwned(id, userId);
  if (!terminal) return null;
  if (terminal.companyId !== companyId) return null;
  return terminal;
}

// POST /api/mss/terminals/:id/resize — Resize the terminal PTY
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireTerminalAuth();
    if (auth instanceof NextResponse) return auth;

    const ipCheck = terminalsIpLimiter(req, "terminals:resize");
    if (!ipCheck.allowed) {
      return NextResponse.json(
        { error: "rate_limited" },
        { status: 429, headers: { "Retry-After": String(ipCheck.retryAfterSeconds) } }
      );
    }

    const { id } = await params;
    const svc = getTerminalService();
    const terminal = checkOwnership(svc, id, auth.userId, auth.companyId);
    if (!terminal) {
      return NextResponse.json({ error: "terminal_not_found" }, { status: 404 });
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    }

    const data = resizeSchema.safeParse(body);
    if (!data.success) {
      return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    }

    try {
      await svc.resize(id, auth.userId, data.data.cols, data.data.rows);
    } catch (err) {
      if (err instanceof TerminalError) {
        return NextResponse.json({ error: err.code }, { status: err.status });
      }
      return NextResponse.json({ error: "internal_error" }, { status: 500 });
    }

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "internal_error" }, { status: 500 });
  }
}