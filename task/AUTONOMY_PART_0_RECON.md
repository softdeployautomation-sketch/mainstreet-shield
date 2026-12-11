# PART 0 — Recon (no edits)

## Source of truth
- Spec: `task/TASK_MSS_AUTONOMY_APPROVALS_CLINE_PROMPT.md` (read in full, binding).
- Repo: `/Users/mikeolab/mainstreet-shield` (Next.js 16, Prisma/Postgres, Resend).
- App domain: `https://mainstreetmint.sbs`; sender `noreply@instaweb.top`; display "Mainstreet" / "MSS Agent".

## Confirmed current state (matches spec §1)

### `prisma/schema.prisma`
- `UserSettings` (lines 441–449): `id`, `userId` (@unique), `clineApiKeyEnc`, `clineModelId`, `clineApiEndpoint`. Relation to `User`. **No `autonomousEnabled` column yet.**
- `Notification` (lines 605–625): `id`, `userId`, `type`, `channel`, `status` (@default "pending"), `subject`, `body`, `metadata` (Json), `sentAt`, `failedAt`, `error`, `createdAt`, `readAt`. Indexes on `userId`, `status`, `type`. Owner-scoped via `user` relation. **No new columns needed.**
- `NotificationPreference` (lines 630–642): `emailEnabled`, `workflowApprovalEmail`, `scanCompleteEmail`, `findingNewEmail`, `systemAlertEmail`, etc.
- `MssAgentSession` (lines 358–372): `id`, `userId`, `title`, `vmId`, `status`, `startedAt`, `endedAt`, `commandLog`, `createdAt`, `updatedAt`. Relation to `User`.
- `ClineAgentMessage` (lines 379–389): `id`, `sessionId`, `userId`, `role`, `content` (Json), `createdAt`.

### `lib/settings.ts`
- `UserClineSettings` interface: `clineApiKey`, `clineApiKeyEnc`, `clineModelId`, `clineApiEndpoint`. **No `autonomousEnabled`.**
- `getUserSettings(userId)` selects `clineApiKeyEnc, clineModelId, clineApiEndpoint`; decrypts key; returns null if no row.
- `saveUserSettings(userId, data)` upserts; persists only fields that are `!== undefined`.

### `app/api/settings/cline/route.ts`
- Zod schema: `clineApiKey`, `clineModelId`, `clineApiEndpoint` (all optional). **No `autonomousEnabled`.**
- GET returns `settings` object (or null). POST persists via `saveUserSettings`. Rate-limited (10/IP/15min).

### `components/cline-settings-card.tsx`
- Client card; fetches `/api/settings/cline` on mount; POSTs to same. Local `ClineSettings` interface mirrors `UserClineSettings`.

### `app/settings/page.tsx`
- Server page; renders `ClineSettingsCard settings={null}` inside "Cline Agent Settings" section (tier >= "3"). Also Account section, password prompt, DeleteAccountForm, AdminPromptEditor.

### `components/agent-chat.tsx` (initial session)
- `AgentChat(props = {})` — currently takes only `terminalOpen`, `onToggleTerminal`, `onTerminalEvent`. **No `initialSessionId` / `focusApprovalId` props.**
- Mount effect (lines 787–835): fetches sessions via `GET /api/mss/agent/sessions`; auto-loads preference `localStorage.getItem("mss_last_session")` > most-recent DB session; writes `mss_last_session` on new message send (lines 1539, 1575). **Does not read URL searchParams.**

### `lib/clin/cline-session.ts`
- `mssTools(userId, sessionId)` (line 764) returns `AgentTool[]`; each tool has `name`, `description`, `inputSchema`, `execute`.
- `mss_send_email` (lines 4258–4359): input `{ to, subject, body, html?, fromAgent?, type? }`. Verifies company exists, checks `emailEnabled` pref, creates `Notification` with `metadata: { to, html, companyId, fromAgent }`, sends via `sendEmail`, updates status to sent/failed. Returns `{ notificationId, status, sent, id }`.
- `sendClineMessage(input)` (line 4957): `SendClineMessageInput { sessionId, userId, prompt, ... }`. Persists user message + assistant placeholder, streams via ClineCore, falls back to cold resume (`startClineSession`).
- `withClineSessionLock(sessionId, fn)` (line 436): per-session turn-chain lock.
- `_sessionOwner` map (re-exported from `session-owner.ts`) tracks session → userId ownership.

### `lib/email.ts`
- `sendEmail({ to, subject, html, fromAgent })` → Resend. Returns `{ ok, error, id }`. Sender name: "MSS Agent" if fromAgent else "Mainstreet".

### `lib/prompts/registry.ts`
- `MSS_TOOL_DOCS` documents each tool including `mss_send_email` (line 114). **No `mss_request_human_decision` doc.**
- `SAFETY_INVARIANTS` (line 135) — rules block; no autonomy/hard-stop behavior block yet.

### `components/app-shell/top-bar.tsx`
- No notification bell. Renders tier badge, ThemeToggle, UserMenu.

### `components/app-shell/nav-config.ts`
- `NAV_ITEMS` array (lines 103–148). No Notifications item. `NavItem` supports `badge?: string` and `minTier`.

### Tests / scripts
- `package.json` scripts: `dev`, `build`, `start`, `lint`, `test` (`tsx --test tests/*.test.ts`), `db:generate`, `db:push`, `db:studio`. No `db:deploy`/`prisma migrate deploy` script.
- No existing `prisma/migrations/` directory found (will need to create for Part A migration).

## No blockers
All spec context verified. No contradictions found. Ready for Part A.

## Plan (summary)
- **Part A**: Add `autonomousEnabled` to `UserSettings` (schema + migration), `lib/settings.ts`, settings API Zod schema, new `components/autonomy-toggle.tsx`, render on `/settings`. Unit test for settings mapping. Do NOT run migration against prod.
- **Part B**: Notifications API (GET list + POST read), bell component in TopBar, notifications page, nav item.
- **Part C**: `mss_request_human_decision` tool in `mssTools`, autonomy behavior matrix, email templates, prompt registry docs.
- **Part D**: Approve/deny API, searchParams `await` in agent page, prop threading through workspace → chat, ApprovalBanner + resume.
- **Part E**: Tests, docs, deploy handoff, final report.

Each Part stops after `npx tsc --noEmit` (+ `npm run build` for A/B/D) and writes its report + checkpoint.

## Files to touch (all Parts)
`prisma/schema.prisma`, `prisma/migrations/<timestamp>_add_autonomous_enabled/migration.sql`, `lib/settings.ts`, `app/api/settings/cline/route.ts`, `components/autonomy-toggle.tsx` (new), `app/settings/page.tsx`, `tests/autonomy-settings.test.ts` (new), `app/api/notifications/route.ts` (new), `app/api/notifications/[id]/read/route.ts` (new), `components/notifications-bell.tsx` (new), `components/app-shell/top-bar.tsx`, `app/dashboard/notifications/page.tsx` (new), `components/app-shell/nav-config.ts`, `lib/clin/cline-session.ts`, `lib/prompts/registry.ts`, `lib/email.ts`, `app/dashboard/agent/page.tsx`, `components/agent-workspace.tsx`, `components/agent-chat.tsx`, `task/TASK_MSS_AUTONOMY_APPROVALS_CLINE_PROMPT.md` (status update).
- `lib/rate-limit.ts` exists — in-memory sliding window, exported `createRateLimiter(windowMs, max)`.