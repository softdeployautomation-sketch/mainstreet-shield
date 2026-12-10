import { NextResponse } from "next/server";
import { createRateLimiter } from "@/lib/rate-limit";
import { requireTerminalAuth } from "@/lib/terminal/auth";
import { getTerminalService } from "@/lib/terminal/singleton";
import { TerminalError } from "@/lib/terminal/service";

export const dynamic = "force-dynamic";

const terminalsIpLimiter = createRateLimiter(60 * 1000, 20); // 20/min per IP

function checkOwnership(
  svc: ReturnType<typeof getTerminalService>,
  id: string,
  userId: string,
  companyId: string | null
) {
  const terminal = svc.getOwned(id, userId);
  if (!terminal) return null;
  if (terminal.companyId !== (companyId ?? "")) return null;
  return terminal;
}

// GET /api/mss/terminals/:id — Get a single terminal
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireTerminalAuth();
    if (auth instanceof NextResponse) return auth;

    const ipCheck = terminalsIpLimiter(_req, "terminals:get");
    if (!ipCheck.allowed) {
      return NextResponse.json(
        { error: "rate_limited" },
        { status: 429, headers: { "Retry-After": String(ipCheck.retryAfterSeconds) } }
      );
    }

    const { id } = await params;
    const svc = getTerminalService();
    const terminal = svc.getPublicOwned(id, auth.userId, auth.companyId);
    if (!terminal) {
      return NextResponse.json({ error: "terminal_not_found" }, { status: 404 });
    }

    return NextResponse.json({ terminal });
  } catch {
    return NextResponse.json({ error: "internal_error" }, { status: 500 });
  }
}

// DELETE /api/mss/terminals/:id — Delete a terminal (idempotent)
export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireTerminalAuth();
    if (auth instanceof NextResponse) return auth;

    const ipCheck = terminalsIpLimiter(_req, "terminals:delete");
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

    try {
      await svc.delete(id, auth.userId);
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