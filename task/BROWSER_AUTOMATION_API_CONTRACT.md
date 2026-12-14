# Browser Automation — API Contract

This document describes the MSS browser automation API contract (Phase 4). It covers the MSS-side HTTP API, the Spacebreaker solver API, and the Spaceworker OTP endpoint.

## Architecture

```
MSS agent tool
  → Spacebreaker api/solver.php (Bearer SB_AGENT_TOKEN)
    → flow_solver_jobs worker
      → lib/solver/browser-client.php
        → Spaceworker POST /api/internal/browser/act (Bearer SPACEBREAKER_BROWSER_TOKEN)
          → browser-act on 127.0.0.1:3405
```

MSS does NOT drive Playwright directly and does NOT reimplement the solver. The MSS agent starts and polls deterministic recipes.

---

## MSS HTTP API

### Authentication

All automation routes require a valid session (`getSession()` from `lib/auth.ts`).

### POST /api/automation/runs

Start a new browser automation run.

**Request body:**
```json
{
  "email": "operator+tag@gmail.com",
  "targetUrl": "https://example.com/signup",
  "spacebreakerSlug": "generic-signup",
  "mode": "signup",
  "account": {
    "firstName": "Operator",
    "lastName": "Test",
    "username": "operatortag",
    "fullName": "Operator Test",
    "birthMonth": "1",
    "birthDay": "1",
    "birthYear": "1990",
    "gender": "unspecified"
  },
  "authorization_ref": "operator-approved-test-..."
}
```

**Response (200):**
```json
{
  "ok": true,
  "runId": "run_...",
  "status": "queued",
  "liveUrl": null,
  "stage": "email"
}
```

**Errors:**
- `401` — Unauthenticated
- `400` — `authorization_ref_required_for_signup` (signup requires non-empty authorization_ref)
- `400` — `automation_disabled` (UserSettings.browserAutomationMode === "off")
- `400` — Spacebreaker error passthrough (`recipe_not_published`, `solver_not_configured`, `domain_not_allowed`)

**Constraints:**
- `off` mode returns `automation_disabled` immediately.
- A published recipe must exist; `startRun` does not auto-publish.
- Signup mode requires non-empty `authorization_ref`.
- Target host must be in the recipe's `allowed_domains` (enforced by Spacebreaker).

### GET /api/automation/runs

List the authenticated user's browser automation runs.

### GET /api/automation/runs/[id]

Get a single run. Add `?refresh=1` to poll Spacebreaker `run_status` and update the MSS row.

### POST /api/automation/runs/[id]/code

Submit a verification code for a pending code request.

**Request body:** `{ "code": "123456" }`

**Response:** `{ "ok": true }`

### POST /api/automation/runs/[id]/cancel

Cancel a running or queued run.

**Response:** `{ "ok": true }`

### POST /api/automation/runs/[id]/reveal

Authenticated, owner-only. Returns the decrypted password once. Audits the reveal.

**Response:** `{ "ok": true, "password": "..." }`

**Never returns plaintext password in logs or notifications.**

### GET/PATCH /api/settings/automation

Get or set automation mode and mailbox.

### POST /api/automation/sweep

Scheduler-protected sweep that advances all active runs and expires code requests.

**Auth:** `Authorization: Bearer <SCHEDULER_TOKEN>` (constant-time compare, same pattern as `/api/notify/fallback-sweep`).

**Add to existing scheduler every minute.**

---

## Spacebreaker Solver API (`api/solver.php`)

### Authentication

`X-SB-Agent-Token` or `Authorization: Bearer <SB_AGENT_TOKEN>`. Shared with `api/agent.php` via `lib/agent-auth.php`.

### Actions

#### run_start

**Request:**
```json
{
  "slug": "gmail",
  "email": "operator+tag@gmail.com",
  "password": "...",
  "mode": "login|signup",
  "account": {
    "firstName": "...",
    "lastName": "...",
    "username": "...",
    "fullName": "...",
    "birthMonth": "1",
    "birthDay": "1",
    "birthYear": "1990",
    "gender": "..."
  },
  "authorization_ref": "..."
}
```

**Response:** `{ ok: true, run: { session_id, job_id, status, stage } }`

**Errors:** `recipe_not_published`, `solver_not_configured`, `domain_not_allowed`, `authorization_ref_required_for_signup`

#### run_status

**Request:** `{ "session_id": 123 }`

**Response:**
```json
{
  "ok": true,
  "run": {
    "session_id": 123,
    "job_id": 456,
    "status": "awaiting_code",
    "stage": "code_entry",
    "mode": "signup",
    "current_step": 3,
    "total_steps": 10,
    "blocker": { "type": "email_code", "detail": null, "number": null },
    "live_url": null,
    "error_code": null,
    "updated_at": "..."
  }
}
```

**Blocker types:** `email_code`, `sms_code`, `tap_number`, `click_yes`, `code_display`, `captcha`, `phone_verification`, `passkey`, `wrong_password`, `consent`, `email_already_registered`, `username_taken`, `bot_check`

#### run_code

**Request:** `{ "session_id": 123, "value": "123456", "kind": "email_code" }`

Writes the value into `flow_sessions.code`, sets trigger/stage, wakes the solver. Records event with `submitted_by=mss`, never the code value.

#### run_cancel

**Request:** `{ "session_id": 123 }`

Marks job `canceled`, sets session stage, clears triggers. Worker stops at next step boundary.

#### recipe_get / recipe_list / recipe_save / recipe_publish

See `api/solver.php` for full request/response shapes.

---

## Spaceworker OTP Endpoint (`/api/internal/otp`)

### Authentication

`Authorization: Bearer <MSS_AUTOMATION_TOKEN>`; constant-time compare; fail closed (503) if unset.

### POST /api/internal/otp

**Request:**
```json
{
  "mailboxEmail": "operator+tag@gmail.com",
  "since": "ISO timestamp",
  "subjectContains": "optional",
  "senderContains": "optional",
  "maxAgeSeconds": 600
}
```

**Response (found):**
```json
{
  "ok": true,
  "found": true,
  "kind": "code",
  "code": "123456",
  "subject": "Your verification code",
  "from": "noreply@example.com",
  "receivedAt": "...",
  "messageId": "...",
  "landedIn": "inbox"
}
```

**Response (not found):**
```json
{
  "ok": true,
  "found": false,
  "reason": "not_found"
}
```

**Reasons:** `not_found`, `timeout`, `mailbox_not_found`, `mailbox_not_configured`

**Constraints:**
- Never accepts host/port/password from caller.
- Resolves only existing active `SeedMailbox` row (exact username match, or plus-alias by stripping `+tag`).
- Never returns raw body; never logs code/body/password.
- Uses `mailparser` for MIME decoding.

---

## MSS Library Functions

### `lib/browser-automation.ts`

- `sbSolverCall(action, payload)` — Spacebreaker client with short timeout (status) / long timeout (start/recipe).
- `startBrowserRun(params)` — enforce mode, ensure published recipe, create MSS run row, call `run_start`.
- `getBrowserRun(userId, runId)` — fetch run by ID with ownership check.
- `submitBrowserCode(params)` — submit code to pending request.
- `cancelBrowserRun(params)` — cancel run via Spacebreaker `run_cancel`.
- `saveBrowserRecipe(params)` — save recipe config via `recipe_save`.
- `publishBrowserRecipe(params)` — publish via `recipe_publish`.
- `buildAccountProfile(email)` — neutral test profile, strong generated password, plus-address alias.
- `pollRun(userId, runId)` — poll Spacebreaker `run_status`, map into MSS, handle code (OTP in full, request in assisted).
- `tickActiveRuns(userId?)` — advance all active runs, expire code requests.

### `lib/clin/browser-automation-tools.ts`

Agent tools spread into `mssTools()`:
- `browser_automation_start`
- `browser_automation_status`
- `browser_automation_submit_code`
- `browser_automation_cancel`
- `browser_automation_list`
- `spacebreaker_solver_config_get`
- `spacebreaker_solver_config_save`
- `spacebreaker_solver_config_publish`

---

## Prisma Models

### UserSettings additions
- `browserAutomationMode String @default("assisted")` — off | assisted | full
- `browserAutomationMailbox String?`

### BrowserAutomationRun
- `id`, `userId`, `targetUrl`, `spacebreakerSlug`, `sessionId Int?`, `jobId Int?`, `mode`, `automationMode`, `status`, `stage`, `blockerType`, `blockerDetail Json?`, `liveUrl`, `accountEmail`, `passwordEnc`, `authorizationRef`, `lastError`, timestamps
- Indexes: `[userId, status]`, `[sessionId]`

### BrowserAutomationCodeRequest
- `id`, `runId`, `userId`, `channel`, `status`, `expiresAt`, `answeredAt`, timestamps
- Index: `[runId, status]`

---

## Notification Behavior

- **full**: Try OTP for `MSS_OTP_WAIT_SECONDS` (default 90). If found, submit and notify "Email code handled automatically" (no code). If not found, create a code request.
- **assisted**: Create a code request immediately.
- Send Telegram first if linked/enabled; otherwise email the user's address with a deep link.
- One pending request per run; resend at most once after expiry.
- No codes/passwords in notification text.

---

## Telegram Commands

- `/code <requestId> <code>` — submit code to owning run.
- Bare 4–8 digit message — accept only if exactly one pending code request for that linked chat.
- On success: reply "Code submitted" (never echo the code).
- On failure: reply safe error, keep request pending if appropriate.
- Does not break existing link-token and agent-chat behavior.