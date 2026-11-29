# TASK 258 — Reload-mid-turn persistence & session tracking

> SVE/Deploy lead working doc. Updated before/after every code edit (playbook insurance).
> Source symptom: send a message → agent runs ("Stop" showing) → reload → UI looks like
> nothing was sent; must wait for the turn to finish, then context is missing.

## Status log

| Time | Step | State |
|---|---|---|
| T0 | Scoped root causes (below) | done |
| T1 | Server incremental persistence (placeholder + throttled updates + finalize) | done |
| T2 | Early session tracking (row + SSE `session` event + localStorage) | done |
| T3 | Per-session turn serialization (`withClineSessionLock`) | done |
| T4 | Client: session event, status render, in-progress polling, done reconcile | done |
| T5 | `npx tsc --noEmit` clean | done |
| T6 | `npm run lint` — no eslint config in repo (ESLint 9 requires `eslint.config.*`); skipped, `tsc` is the gate CI uses | done |
| T7 | Commit on branch, report to owner, ask before deploy | pending |

## Implementation notes (what actually changed)

- `lib/clin/cline-session.ts`
  - `withClineSessionLock()` promise chain per session id (serializes turns).
  - `createTurnAccumulator()` mirrors the client SSE accumulation in arrival
    order; `createTurnFlusher()` throttled ~800ms writer with `stop()` that
    awaits any in-flight write so a late `in_progress` snapshot cannot clobber
    the final `completed` row.
  - `beginAssistantTurn()` creates the `in_progress` placeholder before the
    model runs and marks stale `in_progress` rows `interrupted`.
  - `persistClineTurn()` now supports `rowId` (update-in-place), `status`,
    `blocks`, `error`; `buildTurnBlocks()` extracted.
  - `startClineSession()` / `sendClineMessage()` persist user → placeholder →
    stream-flush → finalize. Cold-resume reuses the same user row + placeholder
    (`skipUserPersist`, `assistantRowId`), and drops the duplicate trailing
    prompt / empty placeholder from `initialMessages`.
  - `clineAgentMessageToMessage()` / `normalizeClineMessageForUi()` carry
    `status`; `ClineUiMessage` gains `status`.
- `app/api/mss/agent/chat/route.ts`
  - Generates `effectiveSessionId` for new chats, upserts `MssAgentSession`
    before the turn, emits `event: session` first, and wraps the turn in
    `withClineSessionLock`. Safe `close()` for cancelled streams.
- `components/agent-chat.tsx`
  - Handles `session` (set id + localStorage + session list), maps `status`,
    renders working/interrupted/failed, polls the transcript while an
    `in_progress` turn is loaded, reconciles from DB on `done`, and only appends
    the final response text when no text streamed (no duplicate).

## Verification log

- `npx tsc --noEmit` → exit 0 (clean) after all edits.
- `npm run lint` → not runnable: repo has no `eslint.config.(js|mjs|cjs)` and
  ESLint 9 refuses to start. CI (`deploy.yml`) gates on `tsc` + `prisma validate`.
- Runtime/DB E2E not executed locally (no reachable dev DB); the deploy CI builds
  on a clean checkout. Manual reload test matrix to run after deploy:
  1. New chat → send long turn → reload mid-turn → user msg + partial assistant
     visible, session in list, polling finalizes without manual refresh.
  2. Reload mid-turn → send new message immediately → queued (lock), no duplicate
     user row, no lost context.
  3. Server restart mid-turn → reload → turn shows `[interrupted]`, new message
     resumes with prior context.


## Root causes (confirmed from code)

1. **New chat vanishes on reload.** `app/api/mss/agent/chat/route.ts` upserts
   `MssAgentSession` only AFTER `sendClineMessage`/`startClineSession` returns
   (lines ~257-269). Client only writes `mss_last_session` on the `done` SSE event
   (`components/agent-chat.tsx:569-572`). Reload mid-turn → no session row and no
   localStorage → session list empty → conversation appears unsent.
2. **In-flight assistant turn never stored.** `persistClineTurn()` is called only
   after the turn completes (`cline-session.ts:4402`, `:4560`). A reload (or a
   server restart) during the turn leaves the user row with no assistant row; the
   partial turn is lost forever.
3. **No turn serialization.** After reload, a new message can reach `core.send()`
   while the previous turn is still running (`session_run_in_progress`). That
   matches `isSessionMissingError` and triggers cold-resume, which rebuilds the
   session from an incomplete DB transcript and clobbers the running turn.

## Fix approach

**Incremental, ordered assistant persistence + early session registration + a
per-session turn lock.**

### Server — `lib/clin/cline-session.ts`
- Add an ordered `MessageBlock` accumulator that mirrors the client's SSE logic
  (text appended to trailing text block, thinking to trailing thinking, tool-result
  merged into its tool-call, scan events in order).
- On turn start (before `core.start`/`core.send`): persist the user row (already
  done) **and** create an assistant placeholder row with
  `content = { blocks: [], status: "in_progress" }`. Capture its id.
- During streaming: throttled (~800ms) `update` of the placeholder with the
  accumulated blocks and `status: "in_progress"`. Snapshot via JSON clone so an
  async write can't see later mutations.
- On completion: `update` the same row with final blocks + `status: "completed"`.
- On failure: `update` with partial blocks + `status: "failed"` + error.
- Starting a new turn marks any leftover `in_progress` rows for that session as
  `"interrupted"` (prevents a perpetual spinner after a server restart).
- `persistClineTurn()` gains `rowId`, `status`, `blocks`, `error` options; keeps
  create-mode for backward compatibility.
- `readClineMessages()` already returns all rows; carry `content.status` through
  `clineAgentMessageToMessage()` → `normalizeClineMessageForUi()` so the UI can
  show in-progress/interrupted. Exclude empty placeholder rows from cold-resume
  `initialMessages`.
- `sendClineMessage()` cold-resume fallback reuses the same user row + assistant
  placeholder (`skipUserPersist`, `assistantRowId`) so a failed `core.send()` does
  not duplicate the user prompt or orphan a row.
- Add `withClineSessionLock(sessionId, fn)` — in-process promise chain so turns on
  the same session serialize instead of racing/clobbering.

### Server — `app/api/mss/agent/chat/route.ts`
- Generate the session id in the route for new chats (`sessionId ?? randomUUID()`).
- Upsert `MssAgentSession` **before** the turn starts (both SSE and JSON paths).
- SSE: emit an early `event: session` with `{ sessionId }` before the turn.
- Wrap the send/start in `withClineSessionLock(effectiveSessionId, …)`.

### Client — `components/agent-chat.tsx`
- Handle the `session` SSE event: set sessionId, write `mss_last_session`
  immediately, add the row to the session list, refresh the list.
- Carry `status` on messages loaded from DB; render a subtle "Agent is working…"
  for `in_progress` and "[interrupted]" for `interrupted`.
- Poll the messages endpoint (~2s, capped) while a loaded assistant message is
  `in_progress` and not sending, so a reloaded page picks up the running turn and
  its completion without another manual refresh.
- On `done`, only append the full response text if no streamed text block exists
  (avoid duplicate text).

## Constraints / non-goals
- No Prisma schema migration: status lives inside the existing `content` JSON.
- Do not change scan/tool execution behavior.
- Turns are serialized only within one server process (matches `next start`
  single-instance deploy); a multi-instance deploy would need a DB lock later.

## Verification
- `npx tsc --noEmit` → 0 errors.
- `npm run lint` → clean (or only pre-existing warnings).
- Manual: send long turn → reload mid-turn → user msg + partial assistant visible,
  session persists, polling completes the turn; send another message → no duplicate
  user row, no context loss.
