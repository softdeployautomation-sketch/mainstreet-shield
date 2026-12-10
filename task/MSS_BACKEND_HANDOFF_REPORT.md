# MainStreet Shield — Backend Handoff Report (corrected)

**Repo:** `/Users/mikeolab/mainstreet-shield`
**Contract:** `task/MSS_TERMINAL_API_CONTRACT.md` v1.1
**Execution environment:** VPS-local shell. No VM, no SSH, no tmux.
**Deployment:** Deployed 2026-12-10 to `/opt/mainstreet-shield`; build `p0-HEJedWQdHF3fjpR1Hx`; service active and health 200. No commit/push was made.

## 1. Correction summary

The original B2–B5 handoff described an `SshTmuxBackend` that targeted a Shield VM
(`shield@vmIp`) and required `MSS_VM_*` env vars. That implementation was
non-functional and did not match the operator's requirement: the terminal must use
the same VPS/local execution environment as the agent, with no VM or SSH.

This corrective pass:

- Replaced the SSH/tmux backend with `LocalExecBackend`.
- Wired backend output into the service so SSE subscribers receive live chunks.
- Added a distinct exit subscription; command-exit lines no longer close SSE.
- Changed input semantics to one full command line per request (Enter), not
  per-keystroke SSH writes.
- Fixed cleanup to destroy the backend, unsubscribe output, emit exit, and purge
  the registry entry.
- Returned `TerminalPublic` from `GET /api/mss/terminals/:id` (no internal fields).
- Rooted `cwd` at `MSS_TERMINAL_CWD` (default `process.cwd()`, i.e.
  `/opt/mainstreet-shield` on the VPS) and rejected relative paths, `..`, and
  shell metacharacters.
- Raised input limit to 300/min per IP after auth; create remains limited.
- Added H14/H15 tests covering local execution and service-to-subscriber streaming.

## 2. Files

- `lib/terminal/backend.ts` — `LocalExecBackend`
  - `/bin/bash -lc <command>`, `cwd` tracked per session, `cd` handled without spawn
  - scrubbed env (`PATH`, `HOME`, `LANG`, `LC_ALL`, `TERM`, `SHELL`, `TMPDIR`)
  - 30s timeout, 256 KB output cap, process-group kill, `detached: true`
  - `onOutput(ref, handler)` per session; `readTail` intentionally empty (service owns replay tail)
- `lib/terminal/service.ts` — registry, limits, TTL cleanup, SSE subscribers, exit subscribers
- `lib/terminal/singleton.ts` — constructs the service with `createLocalExecBackend()`
- `lib/terminal/auth.ts` — session → password → tier 3/5 → company
- `app/api/mss/terminals/route.ts` — list/create; cwd validation
- `app/api/mss/terminals/[id]/route.ts` — public GET; DELETE
- `app/api/mss/terminals/[id]/input/route.ts` — command input
- `app/api/mss/terminals/[id]/resize/route.ts` — display-size tracking
- `app/api/mss/terminals/[id]/stream/route.ts` — SSE `output` / `exit` / `heartbeat`
- `tests/terminal-service.test.ts`, `tests/terminal-hardening.test.ts`

No Prisma schema/migration changes. No Phase 5G protected files edited.

## 3. Limits

| Limit | Value |
|-------|-------|
| Live terminals per user | 3 |
| Terminals per chat session | 1 |
| Idle TTL | 10 minutes since last input/output |
| Hard cap | 60 minutes |
| SSE replay tail | ≤ 64 KB |
| Memory buffer per terminal | ≤ 1 MB |
| Command timeout | 30 seconds |
| Per-command output cap | 256 KB |
| Input rate limit | 300/min per IP (after auth) |
| Resize | cols 20–300, rows 5–100 |

## 4. Security

- Auth and company boundary on every route; cross-user/cross-company → 404.
- Environment is scrubbed of secrets.
- SSE and audit logs contain no command contents, tokens, or env values.
- Commands execute as the `mainstreet-shield.service` user (currently root on the VPS).
  This is intentional for VPS-local administration and is gated by tier 3/5 auth.
- Audit writes (`terminal.create`, `terminal.delete`, `terminal.expire`) never break
  terminal operations.

## 5. Verification

| Gate | Result |
|------|--------|
| `npx tsc --noEmit` | 0 errors |
| `npm run build` | passes; terminal routes compiled |
| terminal service + hardening tests | 35/35 pass |
| live stream wiring | covered by H15 using `LocalExecBackend` |
| production smoke | `LocalExecBackend` ran `id -un; pwd` on the VPS → `root /opt/mainstreet-shield`, exit 0 |

Pre-existing DB-dependent failures remain unrelated (assessment approval, cline
trust boundary) because the local DB is unavailable.

## 6. Residual risks

- Command execution is line-oriented, not a PTY. Long-running interactive programs
  (editors, prompts, REPLs) are not supported; each request starts a new bash.
- The service registry is in-memory; active commands are killed on restart.
- Only one command per terminal runs at a time; concurrent input returns a notice.
- Output bytes are UTF-8 decoded per chunk; binary output should not be requested.
