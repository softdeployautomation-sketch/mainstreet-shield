import { NextResponse } from "next/server";
import { createRateLimiter } from "@/lib/rate-limit";
import { requireTerminalAuth } from "@/lib/terminal/auth";
import { getTerminalService } from "@/lib/terminal/singleton";
import { TerminalError } from "@/lib/terminal/service";
import { z } from "zod";
import path from "node:path";

export const dynamic = "force-dynamic";

const terminalsIpLimiter = createRateLimiter(60 * 1000, 60); // 60/min per IP
const terminalsCreateUserLimiter = createRateLimiter(60 * 1000, 20); // 20/min per user

const createTerminalSchema = z.object({
  title: z.string().min(1).max(80).optional(),
  cwd: z.string().optional().nullable(),
  sessionId: z.string().min(1).max(128).optional(),
});

const TERMINAL_ROOT = path.resolve(
  process.env.MSS_TERMINAL_CWD?.trim() || process.cwd(),
);

function isValidCwd(cwd: string | null | undefined): boolean {
  if (!cwd) return true;
  if (!path.isAbsolute(cwd)) return false;
  if (cwd.includes("..")) return false;
  if (!/^[A-Za-z0-9._/ -]+$/.test(cwd)) return false;
  const target = path.resolve(cwd);
  return target === TERMINAL_ROOT || target.startsWith(`${TERMINAL_ROOT}${path.sep}`);
}

// GET /api/mss/terminals — List the caller's live terminals
export async function GET(req: Request) {
  try {
    const auth = await requireTerminalAuth();
    if (auth instanceof NextResponse) return auth;

    const ipCheck = terminalsIpLimiter(req, "terminals:list");
    if (!ipCheck.allowed) {
      return NextResponse.json(
        { error: "rate_limited" },
        { status: 429, headers: { "Retry-After": String(ipCheck.retryAfterSeconds) } }
      );
    }

    const svc = getTerminalService();
    const terminals = svc.list(auth.userId);

    return NextResponse.json({ terminals });
  } catch {
    return NextResponse.json({ error: "internal_error" }, { status: 500 });
  }
}

// POST /api/mss/terminals — Create a terminal
export async function POST(req: Request) {
  try {
    const auth = await requireTerminalAuth();
    if (auth instanceof NextResponse) return auth;

    const ipCheck = terminalsIpLimiter(req, "terminals:create");
    if (!ipCheck.allowed) {
      return NextResponse.json(
        { error: "rate_limited" },
        { status: 429, headers: { "Retry-After": String(ipCheck.retryAfterSeconds) } }
      );
    }

    const userCheck = terminalsCreateUserLimiter(req, `terminals:create:user:${auth.userId}`);
    if (!userCheck.allowed) {
      return NextResponse.json(
        { error: "rate_limited" },
        { status: 429, headers: { "Retry-After": String(userCheck.retryAfterSeconds) } }
      );
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    }

    const data = createTerminalSchema.safeParse(body);
    if (!data.success) {
      return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    }

    if (!isValidCwd(data.data.cwd)) {
      return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    }

    const svc = getTerminalService();
    let terminal;
    try {
      terminal = await svc.create(auth.userId, auth.companyId ?? "", {
        title: data.data.title,
        cwd: data.data.cwd ?? null,
        sessionId: data.data.sessionId ?? null,
      });
    } catch (err) {
      if (err instanceof TerminalError) {
        return NextResponse.json({ error: err.code }, { status: err.status });
      }
      return NextResponse.json({ error: "internal_error" }, { status: 500 });
    }

    return NextResponse.json({ terminal }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "internal_error" }, { status: 500 });
  }
}