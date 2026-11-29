import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { z } from "zod";
import { db } from "@/lib/db";
import {
  sendClineMessage,
  startClineSession,
  isClineAuthError,
  withClineSessionLock,
} from "@/lib/clin/cline-session";

const chatSchema = z.object({
  message: z.string().min(1),
  sessionId: z.string().nullable().optional(),
  modelId: z.string().optional(),
  userImages: z.array(z.string()).optional(),
  userFiles: z.array(z.string()).optional(),
});

export const dynamic = "force-dynamic";

// Track the chat session row BEFORE the turn runs so a page reload mid-turn
// still finds the conversation in the session list (previously this only ran
// after the turn completed, so a reload during a first turn lost everything).
async function trackSession(
  sessionId: string,
  userId: string,
  title: string,
): Promise<void> {
  try {
    await db.mssAgentSession.upsert({
      where: { id: sessionId },
      update: { status: "active" },
      create: {
        id: sessionId,
        userId,
        status: "active",
        title: title ? title.slice(0, 60) : undefined,
      },
    });
  } catch {
    // Session tracking failure must not block a chat turn.
  }
}

// POST /api/mss/agent/chat — Chat with the MSS Agent (real ClineCore session).
// Replaces the echo stub: every turn now runs through `ClineCore.start`/`send`,
// so replies come from the model (with thinking + tool activity) instead of a
// canned template. Disconnected Cline → short "connect Cline first" error.
export async function POST(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = chatSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const { message, sessionId, modelId, userImages, userFiles } = parsed.data;
  const wantSSE = req.headers.get("accept")?.includes("text/event-stream");

  // Decide the session id up front (new chats get a server-generated id) so the
  // row exists and can be announced before the long turn starts.
  const effectiveSessionId = sessionId ?? randomUUID();
  await trackSession(effectiveSessionId, session.userId, message);

  // ── non-SSE path: existing JSON response (fallback) ─────────────────────
  if (!wantSSE) {
    let result;
    try {
      result = await withClineSessionLock(effectiveSessionId, async () => {
        if (sessionId) {
          // sendClineMessage cold-resumes internally (Phase 0 R1) when ClineCore
          // lost the session — do NOT fall back to startClineSession here (that
          // was amnesia: new prompt only, no history, and R2 double-persist risk).
          let r = await sendClineMessage({
            sessionId,
            userId: session.userId,
            prompt: message,
            userImages,
            userFiles,
          });
          // Only recreate when the session row itself is unknown (deleted / never
          // started) — not for generic send failures.
          if (
            r.status === "failed" &&
            typeof r.error === "string" &&
            /session_not_found|session not found|unusable session|cline_disconnected/i.test(
              r.error,
            )
          ) {
            r = await startClineSession({
              userId: session.userId,
              prompt: message,
              sessionId,
              modelId,
              userImages,
              userFiles,
              resume: true,
            });
          }
          return r;
        }
        return startClineSession({
          userId: session.userId,
          prompt: message,
          sessionId: effectiveSessionId,
          modelId,
          userImages,
          userFiles,
        });
      });
    } catch (err) {
      return NextResponse.json(
        {
          error: err instanceof Error ? err.message : "Cline session failed",
          sessionId: null,
          clineReady: false,
        },
        { status: 500 },
      );
    }

    if (result.status === "failed") {
      const isAuthFailure =
        result.error === "cline_disconnected" ||
        (typeof result.error === "string" && isClineAuthError(result.error));
      if (isAuthFailure) {
        return NextResponse.json(
          {
            error: "connect_cline_first",
            response:
              "Connect your Cline account first (Settings → Cline → \"Log in to Cline\"), then start a new chat.",
            sessionId: null,
            clineReady: false,
          },
          { status: 400 },
        );
      }
      return NextResponse.json(
        {
          error: result.error ?? "Cline session failed",
          sessionId: null,
          clineReady: false,
        },
        { status: 500 },
      );
    }

    return NextResponse.json({
      response: result.response,
      thinking: result.thinking,
      sessionId: result.sessionId,
      clineReady: true,
    });
  }

  // ── SSE path: stream thinking / tool-call / tool-result / content / done ─
  const stream = new ReadableStream({
    async start(controller) {
      const enqueue = (type: string, data: unknown) => {
        try {
          controller.enqueue(
            `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`,
          );
        } catch {
          // Client disconnected — stop trying to enqueue.
        }
      };

      // Closing an already-cancelled stream (client reloaded mid-turn) throws;
      // never let that turn into an unhandled rejection.
      const close = () => {
        try {
          controller.close();
        } catch {
          // already closed / cancelled
        }
      };

      // Announce the session id immediately (before the model runs) so the
      // client can write mss_last_session and survive a reload mid-turn.
      enqueue("session", { sessionId: effectiveSessionId });

      let result;
      try {
        result = await withClineSessionLock(effectiveSessionId, async () => {
          if (sessionId) {
            // Same as non-SSE: send cold-resumes internally on lost ClineCore
            // session (R1); no blanket start fallback (amnesia + R2).
            let r = await sendClineMessage(
              {
                sessionId,
                userId: session.userId,
                prompt: message,
                userImages,
                userFiles,
              },
              (event) => enqueue(event.type, event.data),
            );
            if (
              r.status === "failed" &&
              typeof r.error === "string" &&
              /session_not_found|session not found|unusable session/i.test(r.error)
            ) {
              r = await startClineSession(
                {
                  userId: session.userId,
                  prompt: message,
                  sessionId,
                  modelId,
                  userImages,
                  userFiles,
                  resume: true,
                },
                (event) => enqueue(event.type, event.data),
              );
            } else if (
              r.status === "failed" &&
              typeof r.error === "string" &&
              r.error === "cline_disconnected"
            ) {
              r = await startClineSession(
                {
                  userId: session.userId,
                  prompt: message,
                  sessionId,
                  modelId,
                  userImages,
                  userFiles,
                  resume: true,
                },
                (event) => enqueue(event.type, event.data),
              );
            }
            return r;
          }
          return startClineSession(
            {
              userId: session.userId,
              prompt: message,
              sessionId: effectiveSessionId,
              modelId,
              userImages,
              userFiles,
            },
            (event) => enqueue(event.type, event.data),
          );
        });
      } catch (err) {
        enqueue("error", {
          message: err instanceof Error ? err.message : "Cline session failed",
        });
        close();
        return;
      }

      if (result.status === "failed") {
        const isAuthFailure =
          result.error === "cline_disconnected" ||
          (typeof result.error === "string" && isClineAuthError(result.error));
        if (isAuthFailure) {
          enqueue("error", {
            error: "connect_cline_first",
            response:
              "Connect your Cline account first (Settings → Cline → \\\"Log in to Cline\\\"), then start a new chat.",
            sessionId: null,
            clineReady: false,
          });
        } else {
          enqueue("error", {
            error: result.error ?? "Cline session failed",
            sessionId: null,
            clineReady: false,
          });
        }
        close();
        return;
      }

      enqueue("done", {
        sessionId: result.sessionId,
        response: result.response,
        thinking: result.thinking,
        clineReady: true,
      });
      close();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      "Connection": "keep-alive",
    },
  });
}
