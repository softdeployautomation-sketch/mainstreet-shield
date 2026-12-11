# COMPACT CHECKPOINT — PART 0 (Recon)

## Status
PART 0 COMPLETE — awaiting operator. No edits made anywhere.

## Files read (all confirmed)
`task/TASK_MSS_AUTONOMY_APPROVALS_CLINE_PROMPT.md` (spec), `prisma/schema.prisma`, `lib/settings.ts`, `lib/email.ts`, `lib/prompts/registry.ts`, `app/settings/page.tsx`, `components/cline-settings-card.tsx`, `app/api/settings/cline/route.ts`, `app/dashboard/agent/page.tsx`, `components/agent-workspace.tsx`, `components/agent-chat.tsx` (incl. lines 700–850 session logic), `components/app-shell/top-bar.tsx`, `components/app-shell/nav-config.ts`, `lib/clin/cline-session.ts` (mssTools, mss_send_email, sendClineMessage, withClineSessionLock), `lib/clin/session-owner.ts`.

## Key findings
- `UserSettings`: no `autonomousEnabled` yet (add to schema + migration).
- `Notification`: all needed fields exist; no new columns needed. Owner-scoped by `userId`.
- `agent-chat.tsx`: no `initialSessionId`/`focusApprovalId` props; uses `localStorage mss_last_session`; does NOT read URL searchParams.
- `mss_send_email`: creates Notification with `metadata: { to, html, companyId, fromAgent }`; sends via `sendEmail` (lib/email.ts).
- `withClineSessionLock(sessionId, fn)` and `sendClineMessage({ sessionId, userId, prompt })` exist for Part D resume.
- No `prisma/migrations/` dir exists yet (create for Part A).
- `lib/rate-limit.ts` `createRateLimiter(windowMs, max)` available for rate limiting.

## Next Part
PART A — Persist the autonomy setting + Settings toggle (schema, migration, settings.ts, API route, autonomy-toggle.tsx, settings page, unit test). Do NOT run migration against prod.

## Open questions
None.

## Exact next command (when operator says continue)
Begin Part A: edit `prisma/schema.prisma` to add `autonomousEnabled Boolean @default(false)` to `UserSettings`.