# CLINE EXECUTION PROMPT — MSS Agent autonomy toggle + human approvals

Paste this whole file to Cline. First read `task/TASK_MSS_AUTONOMY_APPROVALS_CLINE_PROMPT.md`
(the detailed spec) and treat it as binding. If anything here contradicts the spec, stop and ask.

Work **one Part at a time**. After each Part: run its checks, write the Part report + compact
checkpoint file, then **STOP** and wait for the operator. Do **not** commit, push, deploy, or run
migrations against production unless the operator explicitly tells you to.

---

## STANDING RULES (do not violate)

- Repo: `mainstreet-shield`. App domain is **https://mainstreetmint.sbs** (use for absolute links).
  Email: Resend, sender `noreply@instaweb.top`, display name "Mainstreet" / "MSS Agent".
- No `.env` access or secrets in code/logs/commits. Only document env in `.env.example`.
- Do NOT weaken/delete tests. Do NOT touch `middleware.ts`, auth code, or terminal tests.
- No new npm dependencies unless truly required; check the repo first.
- Next.js 16: `searchParams` is a `Promise` — always `await` it (see `app/agent/page.tsx`).
- All `Notification` / `MssAgentSession` queries must be owner-scoped by `session.userId`.
- Full `npm test` hangs on DB-dependent tests locally. Use targeted tests
  (`npx tsx --test tests/<file>.test.ts`) plus `npx tsc --noEmit` and `npm run build`.
- Autonomy **never** overrides the hard stops (Section "HARD STOPS" below).
- Keep the existing chat behavior from commit `4408dda` (coalesced response bubble + scroll cap).

---

## CONTEXT (already verified — don't re-litigate)

- `UserSettings` (1:1 `userId`, holds Cline settings) — where the autonomy flag goes.
- `Notification` already has: `userId, type, channel, status (pending|sent|failed|read), subject,
  body, metadata Json, sentAt, failedAt, error, readAt`. No new columns needed for notifications.
- `NotificationPreference` has `emailEnabled`, `workflowApprovalEmail`, etc.
- `mss_send_email` in `lib/clin/cline-session.ts` already creates a Notification and sends via Resend.
- Settings flow: `app/settings/page.tsx` → `components/cline-settings-card.tsx`;
  API `app/api/settings/cline/route.ts`; helpers `lib/settings.ts`.
- Agent chat: `app/dashboard/agent/page.tsx` → `components/agent-workspace.tsx` →
  `components/agent-chat.tsx` (client; currently auto-loads last session, does not read URL).
- Top bar: `components/app-shell/top-bar.tsx` (no bell yet). Nav: `components/app-shell/nav-config.ts`.
- Existing assessment approvals: `app/api/mss/assessment/approvals/[token]/decide/route.ts`.
- Deployment: `.github/workflows/deploy.yml` (workflow_dispatch) rsyncs + builds + restarts; it does
  **not** run migrations.

---

## HARD STOPS (always require a human, even when autonomy is ON)

Scope change / asset not in the current scope snapshot; PII beyond necessity; any DoS-adjacent or
flooding behavior; any code/shell execution on a target (minimal read-only proof only); report
submission. These always create an approval request and wait.

---

## OPERATING PROTOCOL

For every Part:
1. State the Part number and the files you will touch.
2. Implement only that Part.
3. Run: `npx tsc --noEmit` and the relevant targeted tests; run `npm run build` for Parts A, B, D.
4. Write `task/AUTONOMY_PART_<X>_REPORT.md` with: what changed, files, commands + results, risks,
   and what the operator must verify.
5. Write `task/COMPACT_CHECKPOINT_AUTONOMY_PART_<X>.md` with: status, files, tests, open questions,
   exact next Part. Then **STOP** and print: `PART <X> COMPLETE — awaiting operator`.

Do not start the next Part until the operator says "continue".

---

# PART 0 — Recon (no edits)

- Read the spec file and the files in CONTEXT.
- Confirm the current `UserSettings` schema, the `Notification` fields, and how
  `components/agent-chat.tsx` chooses its initial session (`localStorage` key `mss_last_session`).
- Confirm `mssTools` structure and how `mss_send_email` builds `metadata`.
- Output a short plan + any blockers. Do not edit anything. STOP.

Deliverable: `task/AUTONOMY_PART_0_RECON.md` + checkpoint.

---

# PART A — Persist the autonomy setting + Settings toggle

Files:
- `prisma/schema.prisma` — add to `UserSettings`:
  ```prisma
  autonomousEnabled Boolean @default(false)
  ```
- Create a Prisma migration (`prisma/migrations/...`) with:
  ```sql
  ALTER TABLE "UserSettings" ADD COLUMN "autonomousEnabled" BOOLEAN NOT NULL DEFAULT false;
  ```
- `lib/settings.ts` — add `autonomousEnabled: boolean` to `UserClineSettings`; include it in
  `getUserSettings` (default `false`) and `saveUserSettings` (persist only when provided).
- `app/api/settings/cline/route.ts` — add `autonomousEnabled: z.boolean().optional()` to the Zod
  schema; GET returns it; POST persists it.
- New `components/autonomy-toggle.tsx` (client): labelled switch, optimistic state, inline error.
  Copy:
  - Title: **Agent autonomy**
  - ON: "Agent decides and proceeds. You get an email about each action; nothing waits for you."
  - OFF: "Agent emails you an approval request and waits. Approve or deny from the exact chat session."
  - Warning: "Hard-stop actions (scope change, PII, DoS, shell/RCE) always require your approval."
- `app/settings/page.tsx` — render the toggle in a new **Agent Autonomy** section near Cline settings.
- Add a unit test for the settings mapping (default false; toggle round-trip), no DB if possible.

Migration handling: create the migration + commit it, but **do not** run it against production.
Report the exact command the operator must run (`npx prisma migrate deploy`) and where.
Do **not** edit `deploy.yml` in this Part; raise it as an operator decision.

Definition of done:
- Toggle persists across reload; defaults OFF; only affects the current user.
- `npx tsc --noEmit` clean. STOP.

---

# PART B — Notifications: API + top-bar bell + page

Files:
- New `app/api/notifications/route.ts` — `GET ?status=pending|all`; owner-scoped; returns
  `{ items, pendingCount }`, where `pendingCount` counts `status:"pending"` with type
  `agent_approval_required` or `workflow_approval`.
- New `app/api/notifications/[id]/read/route.ts` — `POST`; owner-scoped; sets `readAt=now`,
  `status:"read"`; idempotent.
- New `components/notifications-bell.tsx` (client) — bell in `TopBar`; poll every ~30s and on focus;
  badge when `pendingCount > 0`; dropdown list of pending items (title, action, relative time,
  **Review →** link to `metadata.deepLink`). Mobile-safe.
- `components/app-shell/top-bar.tsx` — mount the bell.
- New `app/dashboard/notifications/page.tsx` (server) — list the user's notifications, newest first,
  with Pending/All filter and a Review link per row.
- `components/app-shell/nav-config.ts` — add a **Notifications** nav item with badge support.

Deep-link format (store in `metadata.deepLink`):
- Agent/workflow decision: `https://mainstreetmint.sbs/dashboard/agent?session=<sessionId>&approval=<notificationId>`
- Assessment-plan approval: `https://mainstreetmint.sbs/dashboard/assessments/<id>` (use `metadata.recordType`/`recordId`).

Definition of done:
- Badge appears for a pending approval; Review opens the exact target; marking read clears it.
- No cross-user reads. `npx tsc --noEmit` + `npm run build` clean. STOP.

---

# PART C — Agent tool `mss_request_human_decision` + behavior + email

Files: `lib/clin/cline-session.ts`, `lib/prompts/registry.ts`, `lib/email.ts`.

1. Add tool `mss_request_human_decision` to `mssTools`:
   Input:
   ```json
   { "action": "string", "target": "string?", "details": "string",
     "risk": "low|medium|high", "sessionId": "string?",
     "recordType": "string?", "recordId": "string?" }
   ```
   Execute:
   - `userId` from the tool context; `operatorEmail` = that user's email.
   - Read `UserSettings.autonomousEnabled` (default false).
   - `sessionId` = input.sessionId or the active session id from context.
   - Build the deep link from `NEXTAUTH_URL`.
   - **OFF / hard stop:** create `Notification { type:"agent_approval_required", channel:"email",
     status:"pending", subject, body, metadata:{ sessionId, action, target, risk, deepLink,
     approvalId, recordType, recordId } }`; send email via `sendEmail({ to: operatorEmail,
     fromAgent:true, ... })` naming the action, target, risk, why a human is needed, and the deep
     link. Return `{ mode:"ask", proceeded:false, notificationId, approvalUrl }`. The agent must STOP.
   - **ON:** create `Notification { type:"agent_autonomous_action", status:"sent",
     metadata:{ sessionId, action, target, risk, autonomous:true, deepLink } }`; send an FYI email;
     return `{ mode:"autonomous", proceeded:true, notificationId }`. The agent proceeds.
2. Extend `mss_send_email` metadata pass-through with `sessionId`, `deepLink`, `workflowId`, `runId`.
3. `lib/prompts/registry.ts`:
   - Document `mss_request_human_decision`.
   - Add behavior: "Before any normally-approval-gated action, call `mss_request_human_decision`.
     If `mode:"ask"` → STOP and wait. If `mode:"autonomous"` → continue. Hard stops always ask."
4. `lib/email.ts`: small helpers that build the absolute deep link from `NEXTAUTH_URL` and the two
   templates (approval request, autonomous FYI). Keep `sendEmail` signature.

Definition of done:
- OFF blocks + creates pending Notification + emails; ON proceeds + creates sent Notification + emails.
- Emails only go to the requesting user's own address.
- `npx tsc --noEmit` clean; add a targeted test for the mode/metadata decision helper if practical. STOP.

---

# PART D — Approve/Deny API + resume the exact chat session

Files:
- New `app/api/mss/agent/approvals/[id]/decide/route.ts` — `POST { decision:"approve"|"deny", note? }`.
  - Auth + ownership: Notification belongs to `session.userId`, `type:"agent_approval_required"`,
    `status:"pending"`; `metadata.sessionId` must belong to the user.
  - Approve: mark Notification `status:"read"`, `readAt=now`; resume the **same** session server-side:
    ```ts
    await withClineSessionLock(sessionId, () =>
      sendClineMessage({ sessionId, userId, prompt:
        `OPERATOR APPROVED the pending action: ${action}. Proceed now within scope.` }));
    ```
    If the session is unavailable, return `{ ok:false, error:"session_unavailable" }` and leave the
    Notification pending. Deny: mark read, append `OPERATOR DENIED ...`, do not resume.
  - Idempotent: already-decided id → `{ ok:true, alreadyDecided:true }`. Rate-limit.
- `app/dashboard/agent/page.tsx` — read `searchParams: Promise<{ session?: string; approval?: string }>`
  with `await`; pass `initialSessionId` and `focusApprovalId` down.
- `components/agent-workspace.tsx` — accept and forward those two props to `AgentChat`.
- `components/agent-chat.tsx` — accept `initialSessionId?`, `focusApprovalId?`:
  - On mount, if `initialSessionId` is set, load that session **instead of** the localStorage/most-recent
    default and write `mss_last_session`.
  - If `focusApprovalId`, fetch that Notification (`GET /api/notifications`) and render an
    **ApprovalBanner** above the message list: action, target, risk, details, **Approve** / **Deny**
    buttons. On click call the decide API, show the result, and continue streaming the resumed turn.
  - Mobile-safe; land scrolled to the banner.

Definition of done:
- Email/notification deep link opens the exact session with the banner; Approve resumes it and the
  agent continues; Deny stops; replay is a no-op; cross-user ids 403/404.
- `npx tsc --noEmit` + `npm run build` clean. STOP.

---

# PART E — Tests, docs, deploy handoff

- Add tests: settings default/round-trip; deep-link builder; hard-stop returns "ask" even when ON;
  approve resumes / deny stops / idempotency / ownership (DB tests only if a test DB is available).
- Update `task/TASK_MSS_AUTONOMY_APPROVALS_CLINE_PROMPT.md` status and add a short runbook.
- Migration/deploy handoff (operator decision, do not do silently):
  - Option 1: operator runs `npx prisma migrate deploy` on the VPS after a DB backup.
  - Option 2: add a guarded `npx prisma migrate deploy` step to `.github/workflows/deploy.yml`
    (only if the operator approves).
- Provide the final live-verification checklist for `.sbs`:
  toggle persists; OFF → pending notification + email + bell + deep link + approve resumes/deny stops;
  ON → FYI email + proceeds; hard stops still ask when ON.

Final gate: `npx tsc --noEmit` ✅, `npm run build` ✅, targeted tests ✅, no secrets, no weakened tests,
owner-scoping verified. Write `task/AUTONOMY_FINAL_REPORT.md` and STOP.

---

## COMMIT SPLIT (only when the operator says to commit)

1. `feat(settings): persist agent autonomy toggle`
2. `feat(notifications): bell + notifications page + deep links`
3. `feat(agent): human-decision tool + autonomy behavior + email templates`
4. `feat(agent): approve/deny API + resume exact session + deep-link banner`
5. `test+docs: autonomy/approvals coverage + migration`
