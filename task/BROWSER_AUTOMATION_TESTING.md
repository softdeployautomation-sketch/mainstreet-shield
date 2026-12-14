# Browser Automation — Testing

## Tests That Exist

### SpaceWorker OTP tests (`tests/otp-inbox.test.ts`)
21 unit tests covering:
- Plus-alias resolution (strip `+tag`, match base address)
- Exact username match
- Code extraction from quoted-printable MIME
- Code extraction from base64 MIME
- Link extraction (verify/confirm/activate/token/code URLs)
- Rejecting unsupported mailbox addresses
- No code found → `found: false`, `reason: "not_found"`
- `maxAgeSeconds` filtering
- Subject/sender filtering
- `mailbox_not_configured` when token unset
- All 21 tests pass.

### MSS contract tests (`tests/contract_solver.php`) — Spacebreaker
Written but not executed (PHP not available in this environment). Covers:
- Session uniqueness (two `run_start` calls from same IP/UA → different session IDs)
- Config hydration includes `purpose`
- Job hydration decodes `account_json` → `account`
- Account sanitization
- Domain validation (reject target host outside `allowed_domains`)

## Tests That Still Need To Be Run

### SpaceBreaker (PHP)
1. `php -l` lint on all changed PHP files:
   - `api/solver.php`
   - `lib/agent-auth.php`
   - `api/agent.php` (verify behavior preserved)
   - `lib/store.php` (migration v16)
   - `lib/flows.php` (`flow_session_start_agent`, config hydrate/save/seed, job hydrate/update)
   - `lib/solver/steps.php` (`solver_step_value` with `$account`, `select`, `check`, `wait`, `press`, `textIncludes`, `solver_signup_blocker`)
   - `bin/solver-worker.php` (account passed to `solver_run_steps`, cancellation check in `solver_run_steps` and `solver_await_auth`)
2. Execute `tests/contract_solver.php` — bad token → 401, session uniqueness, status never contains password/code/token, run_code clears code, run_cancel moves job out of queued/running, recipe save/publish round-trips.

### MSS (TypeScript)
1. `npx tsc --noEmit` — passes with zero errors (verified).
2. `npm run lint` — ESLint not configured in this project (pre-existing condition).
3. Unit tests for `lib/browser-automation.ts`:
   - `startRun` with `off` mode → `automation_disabled`
   - `startRun` with `assisted` mode → creates run, calls Spacebreaker
   - `startRun` with `full` mode → tries OTP, falls back to code request
   - `pollRun` maps Spacebreaker statuses correctly
   - `pollRun` creates exactly one pending code request per run
   - `submitCode` verifies ownership and pending status
   - `cancelRun` cancels run and supersedes pending code requests
   - `tickActiveRuns` expires pending code requests
   - Telegram `/code` routing and bare-code ambiguity rejection
   - Owner isolation (user can only access their own runs)
4. Mock Spacebreaker/Spaceworker fetch in unit tests. Do not use live credentials.

### SpaceWorker (TypeScript)
1. `npx tsc --noEmit` — verify compiles.
2. `npm run test` — run `tests/otp-inbox.test.ts` (21 tests).
3. `npm install` — installs `mailparser`.

## End-to-End Test Plan (Requires Live Environment)

### Test 1: Full-mode run (auto OTP)
1. MSS starts signup run in `full` mode with published recipe.
2. Spacebreaker drives Spaceworker browser.
3. Code arrives at plus-address mailbox.
4. Spaceworker extracts code via `/api/internal/otp`.
5. MSS submits code automatically via `run_code`.
6. Run succeeds.
7. Credentials stored encrypted and revealable via `/api/automation/runs/[id]/reveal`.

### Test 2: Assisted-mode run (Telegram code)
1. MSS starts signup run in `assisted` mode.
2. Code request created immediately.
3. Telegram notification sent to linked chat.
4. Operator sends `/code <requestId> <code>`.
5. MSS submits code via Spacebreaker.
6. Run succeeds.

### Test 3: Failure paths
Each must end in a clear blocker/failure, never false success:
- **Wrong code**: Spacebreaker returns `wrong_password` or code rejected → run fails.
- **Timeout**: OTP not found within `MSS_OTP_WAIT_SECONDS` → code request created, expires after timeout.
- **CAPTCHA**: Spacebreaker returns `captcha` blocker → operator notified.
- **Phone verification**: Spacebreaker returns `phone_verification_required` → operator notified.
- **Unreachable browser**: Spacebreaker returns `spacebreaker_unreachable` → run stays as-is, error logged.

### Test 4: Domain guard
- Signup recipe target host outside `allowed_domains` → `domain_not_allowed` before browser launch.

### Test 5: Gmail login regression
- Existing Gmail login solver still passes after Phase 2 changes (backwards compatible: `$account` defaults to `[]`, all existing actions unchanged).