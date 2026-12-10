# MSS Terminal API Contract — v1 (FROZEN)

**Status:** FROZEN v1.1 — backend implements, frontend consumes. v1.1 corrects the execution environment from an SSH lab VM to the VPS-local shell (no VM/SSH).
**Owner:** Backend engineer. **Consumer:** Frontend engineer.
**Base path:** `/api/mss/terminals`
**Change rule:** Version bump + coordination request + operator approval before any breaking change. Additive fields are allowed if backward-compatible and documented here.

## Authentication and authorization

Every route:
1. `getSession()`; null → `401 { "error": "unauthenticated" }`.
2. `requirePasswordUser(session)`; `!user` or `needPassword` → `403 { "error": "password required" }`.
3. Tier 3 or 5 only → otherwise `403 { "error": "tier_required" }`.
4. Terminal must belong to `session.userId` **and** the user's company. Cross-user/cross-company access → `404 { "error": "terminal_not_found" }` (do not reveal existence).
5. Never trust client-supplied `userId` or `companyId`.

## Types

```ts
type TerminalStatus = "running" | "exited";

interface Terminal {
  id: string;              // opaque, server-generated
  title: string;           // <= 80 chars
  status: TerminalStatus;
  createdAt: string;       // ISO 8601
  lastActivityAt: string;  // ISO 8601
  sessionId?: string | null; // optional chat session association
}
```

## Endpoints

### GET `/api/mss/terminals`
List the caller's live terminals.

- `200 { "terminals": Terminal[] }`
- Never returns another user's terminals.

### POST `/api/mss/terminals`
Create a terminal.

Body (all optional):
```json
{ "title": "string", "cwd": "string", "sessionId": "string" }
```
- `201 { "terminal": Terminal }`
- `409 { "error": "terminal_limit_reached" }` — max 3 live terminals per user.
- `400 { "error": "invalid_request" }` — bad title/cwd/sessionId.
- `cwd` is restricted server-side to the terminal root (`MSS_TERMINAL_CWD`, default `/opt/mainstreet-shield` on the VPS) or a subdirectory; relative paths, `..`, and shell metacharacters are rejected.
- Tier: 3+.

### GET `/api/mss/terminals/:id`
- `200 { "terminal": Terminal }`
- `404 { "error": "terminal_not_found" }` for missing, exited+purged, or not owned.

### DELETE `/api/mss/terminals/:id`
- `200 { "ok": true }`
- Idempotent: deleting an already-deleted/expired terminal returns `200 { "ok": true }` if it was owned; otherwise `404`.
- Kills the backing session and releases resources.

### POST `/api/mss/terminals/:id/input`
Body:
```json
{ "data": "string" }
```
- `200 { "ok": true }`
- `400 { "error": "invalid_request" }` — `data` empty or > 8192 bytes.
- `409 { "error": "terminal_exited" }`
- `429 { "error": "rate_limited" }` — input flood protection.
- `data` is one full command line (send it when the user presses Enter), not per-keystroke input. The VPS-local backend runs it with `/bin/bash -lc <command>` and streams stdout/stderr back over the SSE `output` event. There is no persistent PTY in v1; `cd` is tracked by the backend between commands.

### POST `/api/mss/terminals/:id/resize`
Body:
```json
{ "cols": 80, "rows": 24 }
```
- `200 { "ok": true }`
- `400 { "error": "invalid_request" }` — `cols` 20–300, `rows` 5–100.
- `409 { "error": "terminal_exited" }`

### GET `/api/mss/terminals/:id/stream`
Server-Sent Events. Requires the same auth/ownership checks.

Headers:
```text
Content-Type: text/event-stream
Cache-Control: no-cache, no-transform
Connection: keep-alive
X-Accel-Buffering: no
```

Events:
```text
event: output
data: {"chunk":"..."}

event: exit
data: {"code":0,"reason":"exited"}

event: heartbeat
data: {"at":"<ISO8601>"}
```

- Heartbeat every 15s.
- On client disconnect, unsubscribe; do not leave listeners.
- On terminal exit/expiry, emit `exit` then close the stream.
- Reconnect is a new request; auth is re-checked. Do not replay unbounded history; a bounded tail (<= 64 KB) may be replayed.

## Limits and lifecycle

- Max **3 live terminals per user**; max **1 per chat session** unless the operator changes this.
- Idle TTL: **10 minutes** since last input/output → terminate.
- Hard cap: **60 minutes** total → terminate.
- Output buffer per terminal: **<= 1 MB** in memory; oldest data dropped first.
- Create/delete/list/input rate limited per user and IP.
- Kill on logout/session deletion and on service shutdown where practical.
- Backend must run a cleanup sweep at least every 60s and must not leave zombies.

## Security requirements

- Shell runs as the app process user on the VPS (systemd `mainstreet-shield.service`, currently root). No VM and no SSH are used. Only tier-3/5 authenticated users can create terminals; commands are arbitrary shell by design.
- No docker socket and no privileged flags. The terminal intentionally executes host commands as the service user; protect access through auth, tiers, rate limits, and audit.
- Environment scrubbed of secrets (only `PATH`, `HOME`, `LANG`, `LC_ALL`, `TERM`, `SHELL`, `TMPDIR`); `TERM=xterm-256color`; cwd rooted at the deploy directory.
- No auth tokens, env values, or secrets in logs/SSE.
- Audit metadata only: user id, terminal id, timestamps, close reason. No command contents in logs unless the operator explicitly approves a redacted audit format.
- Do not add Prisma tables/models without operator approval. The in-memory registry does not survive an app restart; running commands are killed on delete, expiry, or shutdown.

## Error format

All errors:
```json
{ "error": "<code>" }
```
Standard codes: `unauthenticated`, `password required`, `tier_required`, `forbidden`, `terminal_not_found`, `terminal_limit_reached`, `terminal_exited`, `rate_limited`, `invalid_request`, `internal_error`.

## Frontend expectations

- Must render disconnected/error/loading states honestly.
- Must not fake output while the API is unavailable.
- Must forward resize after layout/sidebar/window changes.
- Desktop: `side` or `bottom`; mobile: `bottom` only.
- Must reconnect SSE with bounded backoff and stop on `exit`.
