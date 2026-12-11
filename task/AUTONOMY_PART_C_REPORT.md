# Part C Report — Agent tool `mss_request_human_decision` + behavior + email

## What changed

### `lib/email.ts` (new functions)
- `buildDeepLink(path, params)` — builds an absolute deep-link URL from `NEXTAUTH_URL` (fallback `http://localhost:3000`).
- `approvalRequestEmail({action, target, details, risk, deepLink})` — HTML template for a human-approval request (autonomy OFF / hard stop).
- `autonomousActionEmail({action, target, details, risk, deepLink})` — HTML template for an autonomous-action FYI (autonomy ON).
- `escapeHtml(s)` — HTML escaping helper.

### `lib/prompts/registry.ts`
- Extended `mss_send_email` doc to include `sessionId`, `deepLink`, `workflowId`, `runId`.
- Added `mss_request_human_decision` doc to `MSS_TOOL_DOCS`.
- Added human-approval-gate behavior to `SAFETY_INVARIANTS`: before any normally-approval-gated action, call `mss_request_human_decision`; `mode:"ask"` → STOP; `mode:"autonomous"` → continue; hard stops always ask even when autonomy is ON.

### `lib/clin/cline-session.ts`
- Imports: added `buildDeepLink`, `approvalRequestEmail`, `autonomousActionEmail` from `lib/email`; `getUserSettings` from `lib/settings`.
- `mss_send_email`: extended input schema with `sessionId`, `deepLink`, `workflowId`, `runId` (all optional); metadata now passes these through.
- New tool `mss_request_human_decision` added to `mssTools` (before closing `];`):
  - Input: `{ action, target?, details, risk: "low"|"medium"|"high", sessionId?, recordType?, recordId? }`.
  - Reads `UserSettings.autonomousEnabled` (default false); `userId` from tool context; `operatorEmail` from `db.user`.
  - Creates `Notification { type: "agent_approval_required"|"agent_autonomous_action", channel: "email", status: "pending"|"sent", metadata: { sessionId, action, target, risk, deepLink, approvalId, recordType, recordId, autonomous } }`.
  - Sends email via `sendEmail({ to: operatorEmail, fromAgent: true, ... })` with the appropriate template.
  - OFF / hard stop: returns `{ mode:"ask", proceeded:false, notificationId, approvalUrl }` — agent must STOP.
  - ON: returns `{ mode:"autonomous", proceeded:true, notificationId }` — agent proceeds.
  - Emails only go to the requesting user's own address.

## Files changed
| File | Change |
|------|--------|
| `lib/email.ts` | Added `buildDeepLink`, `approvalRequestEmail`, `autonomousActionEmail`, `escapeHtml` |
| `lib/prompts/registry.ts` | Documented `mss_request_human_decision`; extended `mss_send_email` doc; added approval-gate behavior to `SAFETY_INVARIANTS` |
| `lib/clin/cline-session.ts` | Extended `mss_send_email` schema + metadata pass-through; added `mss_request_human_decision` tool |
| `tests/email-helpers.test.ts` (new) | Tests for `buildDeepLink` (3 cases) + email templates (2 cases) — 5 tests, all pass |

## Commands + results
- `npx tsc --noEmit` ✅ clean (exit 0)
- `npm run build` ✅ success — all routes including `/api/notifications`, `/dashboard/notifications`, `/settings`, `/dashboard/agent` present
- `npx tsx --test tests/email-helpers.test.ts` ✅ 5/5 pass

## Risks
- `mss_request_human_decision` reads `UserSettings.autonomousEnabled` via `getUserSettings`, which returns `null` if no settings row exists — handled via `?? false` default.
- `db.user.findUnique` for email could return null → returns `{ error: "user_email_not_found" }`.
- Deep link uses `NEXTAUTH_URL` with fallback to `https://mainstreetmint.sbs` — matches production domain.
- The notification is created twice (create + update for deepLink/approvalId) — acceptable since notification id is needed before building the deep link.
- Hard-stop detection is currently only documented in prompts; the tool itself does not programmatically classify hard stops — the agent/prompt layer must enforce this (per spec: "Hard stops always ask").

## Operator must verify
- `npx tsc --noEmit` clean ✅
- `npm run build` clean ✅
- `npx tsx --test tests/email-helpers.test.ts` 5/5 ✅
- No DB-dependent tests for Part C (no test DB available locally).

## Next Part
Part D — Approve/Deny API + resume the exact chat session (`app/api/mss/agent/approvals/[id]/decide/route.ts`, agent page searchParams, agent-workspace, agent-chat ApprovalBanner).

**STOP** — awaiting operator.