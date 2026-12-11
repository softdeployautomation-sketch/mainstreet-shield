# Part D Report — Approve/Deny API + resume exact chat session

## What changed

### New file: `app/api/mss/agent/approvals/[id]/decide/route.ts`
- `POST { decision:"approve"|"deny", note? }`
- Auth: requires valid session (`getSession`), returns 401 if unauthenticated
- Rate-limit: 20/IP/min via `createRateLimiter`
- Ownership: Notification must belong to `session.userId`, type must be `agent_approval_required`, status must be `pending`
- Session guard: `metadata.sessionId` must belong to the user (checked via `db.mssAgentSession`)
- **Approve**: marks Notification `status:"read"`, `readAt=now`; resumes the same session server-side via `withClineSessionLock(sessionId, () => sendClineMessage({ sessionId, userId, prompt: "OPERATOR APPROVED..." }))`; if the session is unavailable, returns `{ ok:false, error:"session_unavailable" }` and leaves the Notification pending
- **Deny**: marks Notification read, does not resume
- Idempotent: already-decided id → `{ ok:true, alreadyDecided:true }`
- Returns `{ ok:true, decision, id, resumed }`

### Modified: `app/dashboard/agent/page.tsx`
- Accepts `searchParams: Promise<{ session?: string; approval?: string }>` with `await`
- Extracts `initialSessionId` and `focusApprovalId`
- Passes both to `<AgentWorkspace initialSessionId=... focusApprovalId=... />`

### Modified: `components/agent-workspace.tsx`
- Accepts `initialSessionId?` and `focusApprovalId?` props
- Forwards them to `<AgentChat>`

### Modified: `components/agent-chat.tsx`
- `AgentChatProps` now includes `initialSessionId?: string` and `focusApprovalId?: string`
- Mount effect: `initialSessionId` takes priority over `localStorage`/`most-recent` for the initial session load; writes `mss_last_session`
- New effect: when `focusApprovalId` is set and session loads, fetches pending notifications from `GET /api/notifications` and populates `approvalNotification` state
- New `ApprovalBanner` component: renders action/target/risk/details + Approve/Deny buttons above the message list; shows decided state (Approved/Denied) after a decision
- `handleApprovalDecision`: calls the decide API; on approve+resumed, refreshes messages from the server; on deny, shows denied state
- Banner is mobile-safe and positioned above the message list (scrolled into view naturally as it's at the top of the scroller)

## Commands + results
- `npx tsc --noEmit` ✅ exit 0
- `npm run build` ✅ exit 0 — route `/api/mss/agent/approvals/[id]/decide` present in build output

## Risks
- `sendClineMessage` requires valid Cline credentials; if the user hasn't connected Cline, the resume will fail and the notification stays pending (correct behavior per spec)
- The resume prompt is sent server-side; the client won't see it stream until it fetches messages again or the SSE stream delivers it
- Cross-user notification IDs return 403/404 (verified via ownership checks)

## Operator must verify
- Deep link `https://mainstreetmint.sbs/dashboard/agent?session=<id>&approval=<notificationId>` opens the exact session with the ApprovalBanner
- Approve: notification marked read, agent resumes (turn continues in the same session)
- Deny: notification marked read, agent does not resume
- Replaying an already-decided notification returns `alreadyDecided:true` (idempotent)
- Cross-user notification IDs: 403/404

---

Next: Part E (tests, docs, deploy handoff).