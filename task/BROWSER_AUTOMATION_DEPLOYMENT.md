# Browser Automation — Deployment & Limitations

## Environment Variables

### MSS (`.env.example`)

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `MSS_AUTOMATION_TOKEN` | Yes | (none) | Bearer token for Spaceworker OTP endpoint (`/api/internal/otp`). Must match SpaceWorker's `MSS_AUTOMATION_TOKEN`. |
| `MSS_AUTOMATION_MAILBOX` | No | (none) | Default automation mailbox (plus-address alias of registered Spaceworker test mailbox). |
| `MSS_OTP_WAIT_SECONDS` | No | `90` | Seconds to wait for email OTP in full mode before falling back to human code request. |
| `MSS_AUTOMATION_RUN_TIMEOUT_MINUTES` | No | `30` | Overall timeout for a browser automation run. |
| `SCHEDULER_TOKEN` | Yes | (none) | Bearer token for scheduler-protected endpoints (`/api/automation/sweep`, `/api/notify/fallback-sweep`). |
| `SPACEBREAKER_BUILDER_URL` / `SPACEBREAKER_URL` | Yes | (none) | Base URL for Spacebreaker API. |
| `SPACEBREAKER_AGENT_TOKEN` / `SB_AGENT_TOKEN` | Yes | (none) | Bearer token for Spacebreaker solver API. |
| `CLINE_ENCRYPTION_KEY` | Yes | (none) | Encryption key for `passwordEnc` via `lib/crypto.ts`. |

### SpaceWorker (`.env.example`)

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `MSS_AUTOMATION_TOKEN` | Yes | (none) | Must match MSS's `MSS_AUTOMATION_TOKEN`. |
| `MAILBOX_ENCRYPTION_KEY` | Yes | (none) | Encryption key for SeedMailbox IMAP passwords. |
| `SPACEBREAKER_BROWSER_TOKEN` | Yes | (none) | Token for browser-act authentication. |
| `BROWSER_ACT_PORT` | No | `3405` | Port for browser-act HTTP server. |
| `BROWSER_ACT_TOKEN` | Yes | (none) | Token for browser-act. |

**Do not set production values in `.env.example`.**

---

## Scheduler Entry

Add the automation sweep to the existing scheduler, running every minute:

```
* * * * * curl -X POST <MSS_URL>/api/automation/sweep \
  -H "Authorization: Bearer <SCHEDULER_TOKEN>" \
  -H "Content-Type: application/json"
```

This advances all active runs (queued/running/awaiting_code/awaiting_device/awaiting_human), expires pending code requests, and sends notifications for succeeded/failed/code-needed runs.

---

## Deployment Checklist

### MSS

1. `npm run db:generate` — regenerate Prisma client (includes new `BrowserAutomationRun` and `BrowserAutomationCodeRequest` models).
2. Run Prisma migration to create the new tables.
3. `npm run build` — verify TypeScript compiles and Next.js builds.
4. Restart the MSS server.
5. Set `MSS_AUTOMATION_TOKEN`, `SCHEDULER_TOKEN`, `CLINE_ENCRYPTION_KEY` in production env.

### Spacebreaker

1. `php -l` on all changed PHP files (`api/solver.php`, `lib/agent-auth.php`, `api/agent.php`, `lib/store.php`, `lib/flows.php`, `lib/solver/steps.php`, `bin/solver-worker.php`).
2. Deploy changed files to the Spacebreaker server.
3. Restart solver workers (`bin/solver-worker.php`).
4. Run the migration in `lib/store.php` (version 16 adds `run_mode`, `account_json`, `purpose` columns).

### SpaceWorker

1. `npm install` — installs `mailparser` dependency.
2. `npm run build` — verify TypeScript compiles and Next.js builds.
3. Restart the SpaceWorker server.
4. Set matching `MSS_AUTOMATION_TOKEN` in production env.
5. Ensure `browser-act` is running on `127.0.0.1:3405`.

---

## Limitations

### Authorization and Scope

- Only authorized targets. A non-empty `authorization_ref` is required for signup recipes.
- The existing `allowed_domains` guard is enforced: a recipe target host must be in that list or the run fails with `domain_not_allowed`.
- Only the operator's registered Spaceworker test mailbox and plus-address aliases are used. Arbitrary IMAP host/password from MSS is never accepted.

### What Is NOT Supported

- No CAPTCHA bypass.
- No SMS farms.
- No fake phone numbers.
- No real-person identity data (use operator-provided test details or neutral generated test profiles).
- No app-only signup bypass.
- No phone verification bypass.
- No bypassing anti-bot systems.

### Site Coverage

- "Any account" means any authorized web signup that can be represented as a deterministic recipe.
- Arbitrary sites require per-site recipes authored once using the Spacebreaker builder tools, then published.
- App-only/phone-only/CAPTCHA-hard sites are human-assisted — the run returns a blocker (e.g. `phone_verification_required`, `captcha`, `bot_check_required`) and notifies the operator.
- If a site requires phone-only verification, the run returns `phone_verification_required` and the operator is notified.

### Security

- Never log or return plaintext passwords, OTP codes, IMAP bodies, or tokens in agent tool output, Telegram messages, or error strings.
- `passwordEnc` is encrypted at rest via `encryptSecret`/`decryptSecret` from `lib/crypto.ts`.
- Password reveal is audited (timestamp written to `lastError`).
- One pending code request per run; resend at most once after expiry.
- No codes/passwords in notification text.

### Testing Limitations

- PHP is not available in this environment — `php -l` lint and contract tests for Spacebreaker could not be executed.
- No browser environment — end-to-end browser automation tests could not be executed.
- No database — Prisma-dependent MSS tests could not be executed.
- TypeScript compiles cleanly (`tsc --noEmit` passes with zero errors).
- SpaceWorker unit tests for OTP parsing (Phase 3) pass with 21 tests.