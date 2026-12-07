# Chat Session Bugs — Scope Document (Rescoped)

> **Status:** Scoping only — no fixes applied yet. Presenting plan first per playbook rules.

## Bugs Reported (5 total)

### Bug A: Cline auth session persists after logout/login
**Symptom:** After logging out of Cline and logging in with a new account, existing chat sessions still use the old Cline auth session. New chats also seem to call the old session.

**Root cause hypothesis:**
- `getCline()` returns a **singleton ClineCore** (`_cline` module-level var) created once per server process lifetime
- `sendClineMessage` and `startClineSession` both call `resolveClineCredentials(userId)` per-request, reading current OAuth token / API key from DB — so credentials *should* rotate on login change
- However, the ClineCore **singleton itself is never recreated or reset** when the user logs out via `clearClineAuthSession`, which only clears the DB row
- The Cline SDK may cache auth state internally on the singleton instance, so even with new credentials resolved, the running ClineCore still uses the old auth context
- `clearClineAuthSession` only zeros the DB row; it does **not** call any ClineCore reset/reauth

**Affected code paths:**
- `lib/clin/cline-session.ts:105-118` — `_cline` singleton, `getCline()`
- `lib/clin/cline-session.ts:4153-4169` — `startClineSession` resolves creds then `core.start()` on singleton
- `lib/clin/cline-session.ts:4374-4387` — `sendClineMessage` resolves creds then `core.subscribe()` / `core.send()` on singleton
- `lib/clin/token-store.ts:196-210` — `clearClineAuthSession` only clears DB, no ClineCore reset

**Scope:** Fix so that logout/login rotates the active Cline auth session for all chat sessions. Options: (1) recreate ClineCore singleton on auth change, (2) add `reauth()` / `reset()` to ClineCore usage, (3) tie ClineCore lifecycle to user auth session.


---

### Bug B: Session history doesn't reorder by recent use
**Symptom:** A session used yesterday stays in the same position in the chat list even after being used today. It does not bubble to the top as "most recent." Users can't keep using one session long-term because newer chats overtake it.

**Root cause hypothesis:**
- `chat/route.ts` (line 126-138) and SSE path (line 238-250) call `db.mssAgentSession.upsert` with only `update: { status: "active" }`
- The `updatedAt` field (if it exists on the model) is **not** updated on each message
- Session list ordering is likely by `createdAt` or by `updatedAt`, but since `updatedAt` never changes after creation, old sessions never bubble to the top

**Affected code paths:**
- `app/api/mss/agent/chat/route.ts:126-138` — non-SSE session tracking upsert
- `app/api/mss/agent/chat/route.ts:238-250` — SSE session tracking upsert
- Prisma schema: `mssAgentSession` model — need to verify `updatedAt` field exists and is auto-updated

**Scope:** Ensure each chat turn updates `updatedAt` on `mssAgentSession` so the session list sorts by last activity. Verify Prisma model has `updatedAt` with `updatedAt: true` or manually set it in the upsert.

---

---

### Bug C: Reload mid-conversation shows stale/incomplete messages
**Symptom:** When having a conversation and reloading/leaving the page, coming back shows the last chat until the agent is done, before showing the rest of the message. Partial/in-flight turns are lost.

**Root cause hypothesis:**
- `persistClineTurn` (cline-session.ts:4118) only writes to DB **after** the turn completes (`status: "completed"`)
- If the user reloads while a turn is in-flight, the DB doesn't have the latest user prompt or partial assistant response
- On cold-resume (`startClineSession` with `resume: true`), `readClineMessages` reads from DB — missing the in-flight turn
- SSE stream is not resumable mid-turn; the client reconnects and only sees completed history

**Affected code paths:**
- `lib/clin/cline-session.ts:4118-4145` — `persistClineTurn` (write-after-completion only)
- `lib/clin/cline-session.ts:4329-4346` — `sendClineMessage` reads messages after turn completes
- `lib/clin/cline-session.ts:4541-4557` — `startClineSession` reads messages after turn completes
- `app/api/mss/agent/chat/route.ts` — client receives SSE stream, no client-side buffering of partial turns


---

### Bug D: After reload during/after agent running, next message fails with unauthentication error (NEW)
**Symptom:** When the agent is running (mid-turn or just completed), the user reloads the page. After the agent completes, sending a new message shows "unauthentication error" or "failed" — unless the user switches to a new chat session.

**Root cause hypothesis:**
- On reload, the client reconnects to an existing `sessionId`, but the ClineCore singleton may have been recreated (serverless cold start) and lost track of that session
- `sendClineMessage` calls `core.subscribe(sessionId)` / `core.send(sessionId)` on the singleton — if ClineCore doesn't know about that `sessionId` anymore, it throws `session_not_found` or `cline_disconnected`
- The cold-resume path in `sendClineMessage` may not be triggering correctly on `session_not_found` errors, OR the credentials (`resolveClineCredentials`) return null after reload because the OAuth token cookie isn't being sent/validated
- When switching to a **new chat**, `startClineSession` is called (no existing `sessionId`), which creates a fresh ClineCore session — that's why it works
- The `cline_disconnected` error is returned when `resolveClineCredentials` returns null

**Affected code paths:**
- `lib/clin/cline-session.ts:4374-4387` — `sendClineMessage` returns `cline_disconnected` when no creds
- `lib/clin/cline-session.ts:4494-4528` — cold-resume on `isSessionMissingError`, but may not cover all error types
- `lib/clin/cline-session.ts:4248-4293` — auth error retry in `startClineSession`
- `app/api/mss/agent/chat/route.ts:63-77` — cold-resume fallback on `session_not_found` / `unusable session`
- `lib/auth.ts:17-33` — `getSession()` reads `shield-session` cookie; if cookie missing/invalid after reload, `session` is null → 401 unauthenticated

**Scope:** Fix the post-reload message path so existing sessions resume correctly after ClineCore restart/serverless cold start. Options: (1) expand cold-resume fallback to cover all failure types in `sendClineMessage`, (2) ensure `resolveClineCredentials` always returns valid creds after reload, (3) client-side session validation before sending.

---

### Bug E: Agent tool/command output appears above thinking messages — users must scroll up to see what the agent is running
**Symptom:** Every time the agent runs a tool/command, the tool output message appears at the top of the chat, while the agent's thinking/message appears at the bottom. Users need to scroll up to see what the agent is currently running/executing.

**Root cause hypothesis:**
- Chat message ordering in the frontend places tool-call/tool-result messages before assistant-thinking messages, or the SSE stream delivers tool results before the assistant message
- The UI renders messages in server-returned order without re-sorting by timestamp or semantic grouping (thinking → tool call → tool result → assistant response)
- There may be no "message ordering" or "grouping" logic that keeps related thinking+tool+result together in chronological flow

**Affected code paths:**
- `app/api/mss/agent/chat/route.ts` — SSE stream delivers messages; ordering of tool results vs assistant thinking
- `lib/clin/cline-session.ts:4329-4346` — `sendClineMessage` reads/returns messages after turn completes
- Frontend chat UI (message list rendering) — needs grouping/ordering fix

**Scope:** Fix message ordering so assistant thinking comes first, followed by tool calls and results, then assistant response — in a single coherent thread that users read top-to-bottom without scrolling up.

---

## Affected Files Summary

| File | Role |
|------|------|
| `lib/clin/cline-session.ts` | ClineCore singleton, `sendClineMessage`, `startClineSession`, `persistClineTurn`, credential resolution, cold-resume |
| `lib/clin/token-store.ts` | `clearClineAuthSession`, `getClineOAuthToken`, `getValidClineOAuthToken` |
| `app/api/mss/agent/chat/route.ts` | Chat endpoint, session tracking upsert (status only, no `updatedAt`), cold-resume fallback |
| `lib/auth.ts` | `getSession()` — reads `shield-session` cookie |
| `prisma/schema.prisma` | `mssAgentSession` model — verify `updatedAt` field |

---

## Open Questions (for discussion)

1. **Bug A:** Should logout destroy the ClineCore singleton and force recreation on next chat? Or should credentials be passed per-turn to a persistent ClineCore?
2. **Bug B:** Does `mssAgentSession` already have `updatedAt` with auto-update? If not, add it and update on every message.
3. **Bug C:** Should in-flight turns be optimistically persisted so reload shows partial progress? Or is completed-only acceptable?
4. **Bug D:** Should `sendClineMessage` expand its cold-resume fallback to catch `cline_disconnected` and generic auth errors (not just `session_not_found`)? Should the client validate session before sending?
5. **Bug E:** Should message ordering be fixed server-side (in `sendClineMessage` / SSE stream) or client-side (frontend message rendering)? What's the correct display order: thinking → tool calls → tool results → assistant response?

---

## Next Step

Present this scope for review. Once approved, implement fixes per bug in priority order.
