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

// Attachment limits (must match client-side constants in agent-chat.tsx).
const MAX_ATTACHMENTS = 5;
const MAX_FILE_SIZE_MB = 10;
const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024;
const MAX_TOTAL_SIZE_MB = 25;
const MAX_TOTAL_SIZE_BYTES = MAX_TOTAL_SIZE_MB * 1024 * 1024;
const ALLOWED_MIME = [
  /^image\/(jpeg|png|gif|webp|svg\+xml)$/,
  /^application\/pdf$/,
  /^text\/(plain|markdown|css|html|javascript|json)$/,
  /^application\/(json|javascript)$/,
];

function mimeAllowed(type: string): boolean {
  return ALLOWED_MIME.some((re) => re.test(type));
}

const chatSchema = z.object({
  message: z.string().optional(),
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
    const existing = await db.mssAgentSession.findUnique({
      where: { id: sessionId },
      select: { userId: true },
    });
    // Reject cross-user session attachment: a client-supplied sessionId that
    // belongs to a different user must not be upserted or used.
    if (existing && existing.userId !== userId) {
      throw new Error("session_owned_by_another_user");
    }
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
  } catch (err) {
    if (err instanceof Error && err.message === "session_owned_by_another_user") {
      throw err;
    }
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
  const messageText = message ?? "";
  const wantSSE = req.headers.get("accept")?.includes("text/event-stream");

  // ── attachment validation (defense-in-depth; client validates too) ───────
  const images = userImages ?? [];
  const files = userFiles ?? [];
  const attachments = [...images, ...files];
  if ((!messageText || messageText.trim() === "") && attachments.length === 0) {
    return NextResponse.json(
      { error: "Message or attachment required" },
      { status: 400 },
    );
  }
  if (attachments.length > MAX_ATTACHMENTS) {
    return NextResponse.json(
      { error: `Maximum ${MAX_ATTACHMENTS} attachments per message` },
      { status: 400 },
    );
  }
  let totalSizeBytes = 0;
  for (const dataUrl of attachments) {
    const mime = dataUrl.match(/^data:([^;]+)/)?.[1];
    if (mime && !mimeAllowed(mime)) {
      return NextResponse.json(
        { error: `Unsupported attachment type: ${mime}` },
        { status: 400 },
      );
    }
    // Estimate size from base64 data URL (roughly 3/4 of the base64 string).
    const b64 = dataUrl.split(",")[1] ?? "";
    totalSizeBytes += Math.floor((b64.length * 3) / 4);
    if (totalSizeBytes > MAX_TOTAL_SIZE_BYTES) {
      return NextResponse.json(
        { error: `Total attachment size exceeds ${MAX_TOTAL_SIZE_MB} MB` },
        { status: 400 },
      );
    }
    const perFileBytes = Math.floor((b64.length * 3) / 4);
    if (perFileBytes > MAX_FILE_SIZE_BYTES) {
      return NextResponse.json(
        { error: `Attachment exceeds ${MAX_FILE_SIZE_MB} MB per file` },
        { status: 400 },
      );
    }
  }

  // Decide the session id up front (new chats get a server-generated id) so the
  // row exists and can be announced before the long turn starts.
  const effectiveSessionId = sessionId ?? randomUUID();
  try {
    await trackSession(effectiveSessionId, session.userId, messageText);
  } catch (err) {
    if (err instanceof Error && err.message === "session_owned_by_another_user") {
      return NextResponse.json(
        { error: "session_owned_by_another_user" },
        { status: 403 },
      );
    }
  }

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
            prompt: messageText,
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
              prompt: messageText,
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
          prompt: messageText,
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
                prompt: messageText,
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
                  prompt: messageText,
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
                  prompt: messageText,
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
              prompt: messageText,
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
