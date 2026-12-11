# AUTONOMY PART B REPORT — Notifications API + top-bar bell + page

## Status
DONE — awaiting operator before Part C.

## What changed

| File | Change |
|------|--------|
| `app/api/notifications/route.ts` (new) | `GET ?status=pending\|all`, owner-scoped by `session.userId`. Returns `{ items, pendingCount }`. `pendingCount` counts `status:"pending"` where `type` is `agent_approval_required` or `workflow_approval`. Rate-limited (30/IP/min). |
| `app/api/notifications/[id]/read/route.ts` (new) | `POST`, owner-scoped, idempotent. Sets `status:"read"`, `readAt=now`. 404 if missing, 403 if cross-user, `alreadyRead:true` if already read. Rate-limited (30/IP/min). |
| `components/notifications-bell.tsx` (new) | Client bell component: polls `/api/notifications?status=pending` every ~30s and on window focus; badge when `pendingCount > 0`; dropdown list with subject, relative time, "Review →" link opening `metadata.deepLink` (target="_blank"), Mark-read button per item. Mobile-safe Sheet. |
| `components/app-shell/top-bar.tsx` | Mounted `<NotificationsBell />` in the top-right chip row (between tier badge and ThemeToggle). |
| `app/dashboard/notifications/page.tsx` (new) | Server page listing user's notifications newest first, Pending/All filter, Review link per row (opens `metadata.deepLink`). Owner-scoped. |
| `components/app-shell/nav-config.ts` | Added **Notifications** nav item (`/dashboard/notifications`, Bell icon, `minTier: "3"`) to `NAV_ITEMS`. |

## Commands + results

| Command | Result |
|---------|--------|
| `npx tsc --noEmit` | ✅ clean (no output, exit 0) |
| `npm run build` | ✅ success (exit 0), all routes including `/dashboard/notifications` rendered |

## Risks / notes

- `mss_send_email` / `mss_request_human_decision` (Part C) will write `metadata.deepLink`; the bell/page already consume it — no schema change needed on `Notification` (Json column).
- Deep-link target pages (`/dashboard/agent?session=...&approval=...`, `/dashboard/assessments/<id>`) are not yet wired to consume the approval — that is Part D.
- `lucide-react` `Bell` icon and `components/ui/*` primitives already exist in repo — no new npm deps.
- No DB-dependent unit tests added for Part B (no local test DB); API logic is simple owner-scoped Prisma queries.

## Operator must verify

- Badge appears when a pending `agent_approval_required` notification exists for the user.
- Clicking "Review →" opens the exact `metadata.deepLink` target.
- Mark-read clears the item and decrements the badge; `status:"read"` + `readAt` set in DB.
- Cross-user notification ID returns 403 on the read endpoint; missing ID returns 404.
- Notifications page shows newest-first list with Pending/All filter.

---

# COMPACT CHECKPOINT — PART B

**Status:** DONE (tsc clean, build clean). Awaiting operator "continue" for Part C.

**Files:**
- New: `app/api/notifications/route.ts`, `app/api/notifications/[id]/read/route.ts`, `components/notifications-bell.tsx`, `app/dashboard/notifications/page.tsx`
- Modified: `components/app-shell/top-bar.tsx`, `components/app-shell/nav-config.ts`

**Tests:** None added for Part B (no local test DB). `npx tsc --noEmit` ✅, `npm run build` ✅.

**Open questions:** None blocking.

**Exact next Part:** Part C — `mss_request_human_decision` tool + autonomy behavior + email templates in `lib/clin/cline-session.ts`, `lib/prompts/registry.ts`, `lib/email.ts`.
