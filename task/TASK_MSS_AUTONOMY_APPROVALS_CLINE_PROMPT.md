# TASK — MSS Agent Autonomy Toggle + Human Approvals (staged Cline prompt)

Status: IMPLEMENTED (Parts A–E complete). Chat streaming/height regression is fixed separately
(commit `fix(chat): coalesce streamed thinking/text ...`).
App domain is **https://mainstreetmint.sbs** (use for absolute links). Email is sent from
`noreply@instaweb.top` via Resend; only the display name changes ("Mainstreet" / "MSS Agent").

---

## 0. Goal

Let a user choose how the MSS Agent handles actions that normally need a human:

- **Autonomy ON** — agent decides and proceeds. It still **emails a notification** describing the
  action it is taking (for awareness), but it does **not** block.
- **Autonomy OFF** (default) — agent **emails an approval request and waits**. The user can approve
  or deny from the exact chat session.

Hard-stop actions are **never** auto-approved even when autonomy is ON (see §6).

The user must be able to find a pending approval easily: a notification badge in the top bar and a
notifications page, and the email links **directly to the exact chat session** with the approval card
in view.

---

## 1. Current state (verified)

- `prisma/schema.prisma`:
  - `UserSettings` (1:1 `userId`, already holds Cline settings) — **best place for the toggle**.
  - `Notification` (userId, type, channel, status: pending|sent|failed|read, subject, body,
    metadata Json, sentAt, failedAt, error, readAt) — **use as-is; no new columns needed**.
  - `NotificationPreference` (emailEnabled, inAppEnabled, workflowApprovalEmail, …).
  - `ApprovalToken` (token, workflowId, runId, stepId, action, decidedById, decidedAt, expiresAt, usedAt)
    — existing single-use token flow for assessment-plan approvals.
  - `MssAgentSession` (chat session), `ClineAgentMessage` (persisted turns).
- Settings: `app/settings/page.tsx` (server), `components/cline-settings-card.tsx`,
  `app/api/settings/cline/route.ts`, `lib/settings.ts` (`getUserSettings` / `saveUserSettings`).
- Agent chat UI: `app/dashboard/agent/page.tsx` → `components/agent-workspace.tsx` →
  `components/agent-chat.tsx` (client). `AgentChat` currently auto-loads the last session from
  `localStorage` / most-recent; it does **not** read a session from the URL.
- Tools: `lib/clin/cline-session.ts` (`mssTools`), docs in `lib/prompts/registry.ts`
  (`SAFETY_INVARIANTS`). `mss_send_email` already creates a `Notification`, sends via Resend, and
  stores `metadata: { to, html, companyId, fromAgent }`.
- Top bar: `components/app-shell/top-bar.tsx` (no notification bell yet).
- Existing assessment approvals: `app/api/mss/assessment/approvals/[token]/decide/route.ts`.

Next.js 16: `searchParams` is a `Promise` — `const { session } = await searchParams;`.

---

## 2. Data changes

Add one column (default OFF):

```prisma
model UserSettings {
  // …existing…
  autonomousEnabled Boolean @default(false)
}
```

Migration (commit a Prisma migration; do not hand-edit prod without a backup):

```sql
ALTER TABLE "UserSettings" ADD COLUMN "autonomousEnabled" BOOLEAN NOT NULL DEFAULT false;
```

> **Deploy note:** `.github/workflows/deploy.yml` does **not** run migrations. Either add a guarded
> `npx prisma migrate deploy` step to the VPS restart block, or apply the ALTER manually on the VPS
> after taking the nightly backup. Record which was done in the task log.

No other schema changes. Notification state is expressed with existing `type` / `status` / `metadata`:

- `type: "agent_approval_required"` — needs a human decision (status `pending`).
- `type: "agent_autonomous_action"` — FYI of an action taken in autonomy (status `sent`).
- `metadata: { sessionId, workflowId?, runId?, action, target, risk, deepLink, approvalId, recordType?, recordId? }`.

---

## 3. Part A — Settings toggle (persist + UI)

**Files:** `prisma/schema.prisma`, `lib/settings.ts`, `app/api/settings/cline/route.ts`,
`app/settings/page.tsx`, new `components/autonomy-toggle.tsx` (client).

1. Extend `UserClineSettings` + `getUserSettings` + `saveUserSettings` with `autonomousEnabled: boolean`.
2. Extend the Zod schema in `app/api/settings/cline/route.ts`:
   `autonomousEnabled: z.boolean().optional()`; GET returns it (`?? false`); POST persists only when present.
3. New `components/autonomy-toggle.tsx`: a labelled switch bound to the API with optimistic state and
   inline error. Copy:
   - Title: "Agent autonomy"
   - ON: "Agent decides and proceeds. You get an email notification of each action; nothing waits for you."
   - OFF: "Agent emails you an approval request and waits. Approve or deny from the exact chat session."
   - Warning line: "Hard-stop actions (scope change, PII, DoS, shell/RCE) always require your approval."
4. Render it on `/settings` in a new "Agent Autonomy" section (place near Cline Agent Settings).
5. `GET /api/settings/cline` must reflect the saved value on reload. Add a unit test for the mapping.

**Acceptance:** toggling persists, survives reload, defaults OFF, only affects the current user.

---

## 4. Part B — Notifications infrastructure (bell + page)

**Files:** new `app/api/notifications/route.ts`, new `app/api/notifications/[id]/read/route.ts`,
new `components/notifications-bell.tsx`, `components/app-shell/top-bar.tsx`,
new `app/dashboard/notifications/page.tsx`.

1. `GET /api/notifications?status=pending|all` — owner-scoped (`userId = session.userId`), returns
   `{ items: [...], pendingCount }`. Only include `agent_approval_required` + `workflow_approval` in the
   bell count; the page lists all types. Never leak other users' rows.
2. `POST /api/notifications/[id]/read` — owner-scoped; sets `readAt`/`status:"read"`.
3. `components/notifications-bell.tsx` (client): bell icon in `TopBar`, polls `/api/notifications` every
   ~30s (or on focus), shows a badge when `pendingCount > 0`, opens a dropdown listing pending items with
   title, action, relative time, and **Review →** linking to `metadata.deepLink`. Mobile-safe.
4. `app/dashboard/notifications/page.tsx` (server): list notifications for the user, newest first, with
   filters (Pending / All) and a Review link per row. Add a nav item "Notifications" with a badge (reuse
   `NAV_ITEMS`; keep it near Overview/Assessments).
5. Deep-link target format: `/dashboard/agent?session=<sessionId>&approval=<notificationId>`
   (assessment-plan approvals instead link to `/dashboard/assessments/<id>`, using `metadata.recordType`).

**Acceptance:** badge appears for a pending approval within one poll; clicking Review opens the exact
chat session; marking read clears the badge; no cross-user access.

---

## 5. Part C — Agent tool + behavior matrix + email

**Files:** `lib/clin/cline-session.ts`, `lib/prompts/registry.ts`, `lib/email.ts`.

1. New tool `mss_request_human_decision` in `mssTools`:
   ```json
   { "action": "string", "target": "string?", "details": "string", "risk": "low|medium|high",
     "sessionId": "string?", "recordType": "string?", "recordId": "string?" }
   ```
   Execute:
   - Resolve `userId` → `UserSettings.autonomousEnabled` (default false).
   - Build `deepLink = `${process.env.NEXTAUTH_URL}/dashboard/agent?session=${sessionId}&approval=${notificationId}``
     (use the actual notification id after create; for the autonomous case link to the session only).
   - **If OFF:** create `Notification { type:"agent_approval_required", channel:"email", status:"pending",
     subject, body, metadata:{ sessionId, action, target, risk, deepLink, approvalId, recordType, recordId } }`,
     send email via `sendEmail({ to: operatorEmail, fromAgent:true, ... })` that names the action, target,
     risk, why it needs a human, and the deep link. Return `{ mode:"ask", proceeded:false, notificationId, approvalUrl }`.
     The agent **stops** after this tool call (do not continue the action).
   - **If ON** (and not a hard stop, §6): create `Notification { type:"agent_autonomous_action",
     status:"sent", metadata:{ sessionId, action, target, risk, autonomous:true, deepLink } }`, send the
     FYI email, return `{ mode:"autonomous", proceeded:true, notificationId }`. The agent **proceeds**.
   - `operatorEmail` = the requesting user's email (`db.user.findUnique({ where:{ id:userId } })`).
2. Extend `mss_send_email` `metadata` to also accept `sessionId`, `deepLink`, `workflowId`, `runId`
   (pass-through) so any email-created Notification can deep-link.
3. Update `lib/prompts/registry.ts`:
   - Add the tool doc for `mss_request_human_decision`.
   - Add a behavior block: "For any action that normally needs approval, call
     `mss_request_human_decision` first. If it returns `mode:"ask"`, STOP and wait; if `mode:"autonomous"`,
     continue. Hard stops (§6) always ask regardless of mode."
   - Keep company-scoped tools proactive as today.
4. `lib/email.ts`: add small helpers for the two templates (approval request, autonomous FYI) that build
   the absolute deep link from `NEXTAUTH_URL`; keep using `sendEmail`.
5. Do not send email to arbitrary addresses: only the requesting user's own email.

**Acceptance:** OFF blocks + emails a pending approval; ON proceeds + emails an FYI; both create the
right Notification type/status/metadata; message text includes the target and risk.

---

## 6. Hard stops that always ask (even when autonomy is ON)

Never auto-approve: scope change / asset not in the current scope snapshot; PII beyond necessity; any
DoS-adjacent or flooding behavior; any code/shell execution on a target (minimal read-only proof only);
report submission. These call `mss_request_human_decision` and treat the result as `ask` semantics
regardless of the setting.

---

## 7. Part D — Approve/Deny API + resume the exact session

**Files:** new `app/api/mss/agent/approvals/[id]/decide/route.ts`,
`app/dashboard/agent/page.tsx`, `components/agent-workspace.tsx`, `components/agent-chat.tsx`.

1. `POST /api/mss/agent/approvals/[id]/decide` body `{ decision: "approve" | "deny", note?: string }`.
   - Auth + ownership: Notification belongs to `session.userId`, `type === "agent_approval_required"`,
     `status === "pending"`.
   - Validate `metadata.sessionId` belongs to the user (`MssAgentSession.userId`).
   - On **approve**: set Notification `status:"read"`, `readAt:now`; append an operator decision into the
     chat; **resume** the same session server-side:
     ```ts
     await sendClineMessage({ sessionId, userId, prompt:
       `OPERATOR APPROVED the pending action: ${action}. Proceed now within scope.` });
     ```
     (Use the existing session lock/`withClineSessionLock`; if the session is unavailable, return
     `{ ok:false, error:"session_unavailable" }` and leave the Notification pending so the user can retry.)
   - On **deny**: set `status:"read"`, append `OPERATOR DENIED ...`, do not resume; return `{ ok:true, denied:true }`.
   - Rate-limit; return `{ ok, resumed }`.
2. `app/dashboard/agent/page.tsx`: read `searchParams` (`Promise<{ session?: string; approval?: string }>`),
   pass `initialSessionId` and `focusApprovalId` to `AgentWorkspace` → `AgentChat`.
3. `AgentChat`:
   - Accept `initialSessionId?` and `focusApprovalId?`. On mount, if `initialSessionId` is present, load it
     **instead of** the localStorage/most-recent default (and set `mss_last_session`).
   - If `focusApprovalId`, fetch that Notification and render an **ApprovalBanner** above the message list:
     action, target, risk, details, and **Approve** / **Deny** buttons (calls the decide API, shows result,
     then continues streaming the resumed turn).
   - Deep link must work on mobile and land scrolled to the banner.
4. Keep the existing agent website-action confirmation cards working as-is; the approval banner is for
   agent/workflow decisions.

**Acceptance:** clicking the email/notification link opens the exact session with the banner; Approve
resumes the same session and the agent continues; Deny stops it; replaying an already-decided id is a
no-op; cross-user ids return 403/404.

---

## 8. Part E — Tests, docs, deploy

1. Unit tests (no DB where possible; mock Prisma):
   - settings get/save mapping includes `autonomousEnabled` (default false).
   - notification metadata/deep-link builder produces
     `https://mainstreetmint.sbs/dashboard/agent?session=…&approval=…`.
   - hard-stop classifier returns "ask" even when autonomy is true.
2. DB-backed tests (if a test DB is available): OFF creates pending + halts; ON creates sent + proceeds;
   approve resumes; deny stops; ownership enforced.
3. Update `lib/prompts/registry.ts` docs and `task/` notes. Add the migration to the repo.
4. Deploy: commit migration, add guarded `prisma migrate deploy` (or document the manual ALTER), deploy,
   and live-verify on `.sbs`:
   - toggle on/off persists;
   - ON: action produces an FYI email + Notification (`agent_autonomous_action`, sent) and proceeds;
   - OFF: action produces a pending Notification + email; bell badge appears; Review deep-links to the
     exact session; Approve resumes, Deny stops;
   - hard stops still ask when ON.

---

## 9. Constraints

- Do not weaken/delete existing tests; do not touch `middleware.ts` auth gates or terminal tests.
- Do not print or commit secrets. Email uses the existing Resend key (`noreply@instaweb.top`).
- Respect Next.js 16 `searchParams` being a `Promise`.
- All Notification/Session lookups are owner-scoped; never trust a client-supplied userId.
- Autonomous mode never overrides the §6 hard stops.
- Keep the new chat-coalescing + message max-height behavior intact (commit on `main` before this task).

---

## 10. Suggested commit split

1. `feat(settings): persist agent autonomy toggle`
2. `feat(notifications): bell + notifications page + deep links`
3. `feat(agent): human-decision tool + autonomy behavior + email templates`
4. `feat(agent): approve/deny API + resume exact session + deep-link banner`
5. `test+docs: autonomy/approvals coverage + migration`

---

## 11. Runbook (operator-facing)

### Deployment / migration
The migration `prisma/migrations/20261211075633_add_autonomous_enabled/migration.sql` adds
`autonomousEnabled BOOLEAN NOT NULL DEFAULT false` to `UserSettings`. It is committed but **not**
applied to production.

Operator must choose one:
- **Option 1 (manual):** Run `npx prisma migrate deploy` on the VPS after taking a DB backup.
- **Option 2 (workflow):** Add a guarded `npx prisma migrate deploy` step to
  `.github/workflows/deploy.yml` (only in the VPS restart block, gated on manual approval).

Do not run migrations silently as part of this task.

### Live verification on https://mainstreetmint.sbs
1. **Toggle persists:** Go to `/settings`, toggle "Agent autonomy" ON/OFF, reload page, value survives.
2. **Defaults OFF:** New users / fresh settings rows have `autonomousEnabled = false`.
3. **OFF behavior:** Trigger an agent action → pending `Notification` (`agent_approval_required`) +
   email sent → bell badge appears → Review deep link opens exact session → Approve resumes session,
   Deny stops it → replay is a no-op → cross-user 403/404.
4. **ON behavior:** Trigger an agent action → sent `Notification` (`agent_autonomous_action`) +
   FYI email → agent proceeds without waiting.
5. **Hard stops:** Even with autonomy ON, scope-change / PII / DoS / shell-RCE / report-submission
   actions return `mode:"ask"` and create a pending approval notification.
6. **Build/checks:** `npx tsc --noEmit` clean, `npm run build` clean, targeted tests pass.

### Rollback
- Revert the `autonomousEnabled` column via `ALTER TABLE "UserSettings" DROP COLUMN "autonomousEnabled";`
- Revert code to the pre-Part-A commit; no data loss (column is additive, default false).
