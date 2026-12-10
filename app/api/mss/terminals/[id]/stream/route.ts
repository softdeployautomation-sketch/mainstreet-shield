import { NextResponse } from "next/server";
import { requireTerminalAuth } from "@/lib/terminal/auth";
import { getTerminalService } from "@/lib/terminal/singleton";

export const dynamic = "force-dynamic";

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

// GET /api/mss/terminals/:id/stream — Server-Sent Events output stream
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireTerminalAuth();
  if (auth instanceof NextResponse) return auth;

  const { id } = await params;
  const svc = getTerminalService();
  const terminal = checkOwnership(svc, id, auth.userId, auth.companyId);
  if (!terminal) {
    return NextResponse.json({ error: "terminal_not_found" }, { status: 404 });
  }

  const stream = new ReadableStream({
    start(controller) {
      let heartbeat: NodeJS.Timeout | null = null;
      let unsub: (() => void) | null = null;
      let unsubExit: (() => void) | null = null;
      let closed = false;

      const enqueue = (event: string, data: unknown) => {
        if (closed) return;
        const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
        controller.enqueue(new TextEncoder().encode(payload));
      };

      const close = () => {
        if (closed) return;
        closed = true;
        if (heartbeat) clearInterval(heartbeat);
        if (unsub) unsub();
        if (unsubExit) unsubExit();
        try {
          controller.close();
        } catch {
          // already closing/closed
        }
      };

      // Replay bounded tail (<= 64 KB held by service)
      const tail = svc.readTail(id, auth.userId);
      if (tail) {
        enqueue("output", { chunk: tail });
      }

      // If already exited, emit exit and close immediately
      if (terminal.status === "exited") {
        enqueue("exit", { code: 0, reason: "exited" });
        close();
        return;
      }

      unsub = svc.subscribe(id, auth.userId, (chunk) => {
        if (!closed) enqueue("output", { chunk });
      });

      unsubExit = svc.subscribeExit(id, auth.userId, () => {
        if (closed) return;
        enqueue("exit", { code: 0, reason: "exited" });
        close();
      });

      // Heartbeat every 15s
      heartbeat = setInterval(() => {
        enqueue("heartbeat", { at: new Date().toISOString() });
      }, 15 * 1000);
      if (heartbeat.unref) heartbeat.unref();

      // On client disconnect, unsubscribe and close
      req.signal.addEventListener("abort", close);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}