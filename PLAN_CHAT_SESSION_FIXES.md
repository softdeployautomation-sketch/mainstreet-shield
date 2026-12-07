# Chat Session Bugs — Fixes Plan

> **Status:** Fixes documented — ready for implementation. No code changes applied yet.
> **Source:** `PLAN_CHAT_SESSION_BUGS_SCOPE.md` (5 bugs: A–E)

---

## Fix A: Cline auth session persists after logout/login

**Problem:** After logout/login with a new Cline account, existing chats still use the old auth session because the ClineCore singleton is never reset.

**Fix:**
1. In `clearClineAuthSession` (`lib/clin/token-store.ts:196-210`), after clearing the DB row, also reset the ClineCore singleton by setting `_cline = null` (or calling a new `resetCline()` function exported from `cline-session.ts`).
2. Export a `resetCline()` function from `lib/clin/cline-session.ts` that nulls the `_cline` singleton so `getCline()` recreates it on next use with fresh credentials.
3. On login, ensure `getCline()` creates a fresh ClineCore instance (it already does — the singleton is null-checked on creation).

**Files to change:**
- `lib/clin/cline-session.ts` — export `resetCline()` that sets `_cline = null`
- `lib/clin/token-store.ts` — call `resetCline()` after clearing DB row in `clearClineAuthSession`

---

## Fix B: Session history doesn't reorder by recent use

**Problem:** Sessions stay in creation order because `updatedAt` is never refreshed on each message.

**Fix:**
1. Verify `prisma/schema.prisma` `mssAgentSession` model has `updatedAt` field with `@updatedAt` attribute.
2. In `app/api/mss/agent/chat/route.ts`, both upsert paths (line 126-138 and line 238-250), change `update: { status: "active" }` to `update: { status: "active", updatedAt: new Date() }`.

**Files to change:**
- `prisma/schema.prisma` — verify/add `updatedAt DateTime @updatedAt` on `mssAgentSession`
- `app/api/mss/agent/chat/route.ts:126-138` — add `updatedAt` to upsert update
- `app/api/mss/agent/chat/route.ts:238-250` — add `updatedAt` to upsert update

---

## Fix C: Reload mid-conversation shows stale/incomplete messages

**Problem:** In-flight turns are lost on reload because `persistClineTurn` only writes after turn completion.

**Fix:**
1. In `persistClineTurn` (`lib/clin/cline-session.ts:4118-4145`), persist the user's message immediately when a turn starts (status `"in_progress"`), before the agent responds.
2. When assistant thinking/tool results arrive, update the same turn row with partial content (status `"in_progress"`).
3. On turn completion, mark status `"completed"`.
4. On cold-resume, read both completed and in-progress turns so reload shows the latest state.

**Files to change:**
- `lib/clin/cline-session.ts:4118-4145` — `persistClineTurn` writes optimistically at turn start
- `lib/clin/cline-session.ts:4329-4346` — `sendClineMessage` updates turn with partial content during streaming
- `lib/clin/cline-session.ts:4541-4557` — `startClineSession` reads in-progress turns on cold-resume

---

## Fix D: After reload during/after agent running, next message fails with auth error

**Problem:** Post-reload, `sendClineMessage` fails because ClineCore singleton lost track of the session or credentials are null.

**Fix:**
1. Expand the cold-resume fallback in `sendClineMessage` (`lib/clin/cline-session.ts:4494-4528`) to catch all error types (`session_not_found`, `cline_disconnected`, generic auth errors), not just `isSessionMissingError`.
2. Ensure `resolveClineCredentials` always returns valid credentials after reload by validating the OAuth token cookie in `lib/auth.ts:17-33` before proceeding.
3. Add client-side session validation in `app/api/mss/agent/chat/route.ts` before sending — if session is invalid, return a clear error instead of proceeding to ClineCore.

**Files to change:**
- `lib/clin/cline-session.ts:4374-4387` — handle all error types in cold-resume fallback
- `lib/clin/cline-session.ts:4494-4528` — expand cold-resume to cover `cline_disconnected` and auth errors
- `lib/auth.ts:17-33` — validate session cookie before allowing message send
- `app/api/mss/agent/chat/route.ts:63-77` — client-side session validation before sending

---

## Fix E: Agent tool/command output appears above thinking messages — users must scroll up

**Problem:** Tool results render before assistant thinking, forcing users to scroll up to see what the agent is running.

**Fix:**
1. In `sendClineMessage` (`lib/clin/cline-session.ts:4329-4346`), reorder returned messages so assistant thinking comes first, then tool calls/results, then assistant response.
2. In the SSE stream (`app/api/mss/agent/chat/route.ts`), ensure messages are delivered in the order: thinking → tool calls → tool results → assistant response.
3. Frontend chat UI should render messages in server-returned order without re-sorting that breaks semantic grouping.

**Files to change:**
- `lib/clin/cline-session.ts:4329-4346` — reorder messages in `sendClineMessage` return
- `app/api/mss/agent/chat/route.ts` — SSE stream message ordering
- Frontend chat UI — render in server order, preserve semantic grouping

---

## Summary Table

| Bug | Priority | Files | Risk |
|-----|----------|-------|------|
| A — Auth persists after logout | 1 | `cline-session.ts`, `token-store.ts` | Low (singleton reset) |
| D — Auth error after reload | 2 | `cline-session.ts`, `auth.ts`, `chat/route.ts` | Medium (cold-resume logic) |
| B — Session ordering | 3 | `chat/route.ts`, `schema.prisma` | Low (DB field update) |
| C — In-flight turns lost | 4 | `cline-session.ts` | Medium (DB write timing) |
| E — Message ordering | 5 | `cline-session.ts`, `chat/route.ts`, frontend | Low (reordering only) |

---

## Implementation Order

Per playbook rules: implement one bug at a time, run `tsc --noEmit` → 0 errors, commit, then wait for deployment confirmation before starting the next.

1. Fix A (auth rotation)
2. Fix D (post-reload auth error)
3. Fix B (session ordering)
4. Fix C (in-flight persistence)
5. Fix E (message ordering)

---

## Next Step

Review this fixes plan. Once approved, implement Fix A first, then commit and wait for deployment confirmation.