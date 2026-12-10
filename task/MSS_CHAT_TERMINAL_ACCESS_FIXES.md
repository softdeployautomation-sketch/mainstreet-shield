# MSS Chat/Terminal/Access Fixes — single task-agent scope

**Repo:** `/Users/mikeolab/mainstreet-shield`
**Mode:** implement + verify locally. **Do NOT deploy, commit, push, or restart production.**
**Current production:** build `p0-HEJedWQdHF3fjpR1Hx`, service `mainstreet-shield.service`, `/opt/mainstreet-shield`.

**Prior partial run:** a canceled task-agent run already left uncommitted edits in this working tree
(including `app/apply`, `components/apply-form.tsx`, `app/api/auth/apply/route.ts`, login/middleware,
composer, tool-card, agent-chat, sidebar). Audit those edits, keep what is correct, and finish the
full spec. In particular, that run wrongly made `/login` public; revert login to referral-gated.

## Non-negotiable constraints

- No Prisma schema or migration changes.
- Do not edit Phase 5G protected files: `app/api/mss/assessment/plans/[id]/approve-request/route.ts`,
  `app/api/mss/workflows/[id]/route.ts`, `lib/assessment/{approval,orchestrator,planner,program}.ts`,
  `framework/`, `lib/assessment/synthetic/`, `scripts/phase5g2b_*.sql`,
  `tests/phase5g4-end-to-end-rehearsal.test.ts`, Phase 5G reports.
- Do not weaken or delete existing terminal tests. Add tests for new pure helpers where practical.
- Never print/copy `.env` values or secrets.
- Keep terminal auth exactly as-is: session + password user + tier 3/5 + company boundary.
- No fake output/status. Honest loading/empty/error states only.
- Preserve dark/light themes, keyboard access, and `prefers-reduced-motion`.
- Only one task agent edits this batch.

## 1. Agent chat feels slow (typing, session switch, scrolling)

**Symptoms:** typing in the agent composer hangs then catches up; switching sessions does the same;
the transcript scroll sometimes seizes. Large sessions make it worse.

**Root causes identified (verify before changing):**
- `components/agent-chat.tsx` keeps the composer value in its own state, so every keystroke
  re-renders the entire transcript, all `ChatMarkdown`, and all `ToolCard`s.
- `components/chat/tool-card.tsx` calls `JSON.stringify(data, null, 2)` for input **and** output
  on every render even while the card is collapsed. Tool outputs can be megabytes.
- Session switching replaces all messages and then awaits a full session-list refresh,
  leaving the UI apparently frozen until both finish.

**Required changes:**
1. Move composer draft state into `components/chat/composer.tsx` (or otherwise make typing not
   re-render the message list). `AgentChat` should receive the sent text, not every keystroke.
   Keep Enter-to-send, Shift+Enter newline, attachments, Stop, disabled states, and clearing
   behavior intact.
2. Memoize transcript rows: extract a `React.memo` message row (and memoize `ToolCard` and
   `ChatMarkdown`), so a streaming update only re-renders the changed assistant message.
3. Make `ToolCard` lazy: do not stringify input/output unless the card is open; cap rendered
   output (e.g. 20–40k chars with a clear “truncated” note) and compute once with `useMemo`.
4. `switchSession`: show an immediate honest loading state, abort/ignore stale requests with a
   generation counter, set the selected session state before the list refresh, and make the list
   refresh fire-and-forget (`void fetchSessions()`), not awaited. Never let session switching
   appear frozen.
5. Throttle auto-scroll with `requestAnimationFrame`; preserve “user scrolled up => do not
   yank to bottom”. Keep the jump-to-latest control.
6. Verify no accidental render loops from effects added during this work.

## 2. Terminal display and per-terminal history

**Symptoms:** opening a new terminal shows the previous agent command/output; manual runs show
raw tool JSON (`{ "query": ..., "result": ... }`); there is no path prompt; `[exit 0]` noise.
A terminal with no sessions shows a large empty overlay/pane.

**Required changes:**
1. `lib/terminal/backend.ts` (`LocalExecBackend`):
   - Emit an initial prompt containing the actual cwd, e.g. `root@mainstreet-shield:/opt/mainstreet-shield$ `.
   - Echo manual commands as `$ <command>` before running them.
   - After each command (including `cd`), emit a prompt. Remove the noisy `[exit 0]` suffix;
     keep non-zero exit/timeout/signal notices.
   - Keep output cap, timeout, env scrubbing, cwd tracking, and process-group kill.
   - Expose a small pure `formatPrompt(cwd)` / output-normalizing helper if useful for tests.
2. Agent mirror isolation in `components/agent-workspace.tsx` / `components/terminal/terminal.tsx`:
   - Keep a per-terminal feed keyed by terminal id. A newly created terminal must start with only
     the backend prompt — never replay agent commands from before it existed.
   - Append new agent command/output events only to the currently active terminal (if any).
     Commands arriving with no terminal may be dropped; do not dump old history into a later one.
   - Switching tabs may replay that terminal's own feed.
   - Remove the large “agent activity” fallback when no terminal is active. Show a compact,
     clean empty state (“Agent commands appear here as they run” + Start terminal), no giant pane.
3. Normalize mirrored agent tool output before writing to the terminal: parse JSON strings/arrays
   and render the `result`/`output`/`content` text only. Do not render raw `{query,result}` JSON.
   Keep the `$ command` line from `run_commands` tool-call input. If output is already plain text,
   use it unchanged.
4. Manual input remains line-oriented: Enter/Run sends the whole line. No per-keystroke requests.
5. Auto-opening the panel on an agent command is intended; keep it.

## 3. Collapsed sidebar sliver artifact

**Symptom:** with the desktop sidebar collapsed, a narrow ~16px sliver of active nav rows appears
at the left edge like a floating overlay (screenshot 15.36.50).

**Cause:** `components/app-shell/sidebar.tsx` uses `w-4` (16px) when collapsed while nav items keep
their padded/active backgrounds; `overflow-hidden` clips them to a sliver.

**Required change:** collapsed sidebar must be fully hidden (`w-0`, no border) or a deliberate icon
rail; no clipped pills/slivers. Keep the visible MENU reveal handle, hover reveal, pin shortcut, and
the responsive shell (`h-dvh`, `min-h-0` scroll area). Test keyboard focus does not expose hidden
content.

## 4. Public application vs. referral-gated login/signup

**Symptom:** landing “Request access” goes to `/signup`, which requires a referral, so applicants
see “referral required” and cannot apply. Login is also referral-gated.

**Desired model (operator-confirmed):**
- **Apply** is public: anyone can submit an application without login, password, or referral.
- **Login stays referral-gated exactly as today**: `/login` still redirects unless a valid
  `sw_ref` cookie or `?ref=` referral is present. Do NOT make login public.
- **Sign up/create account stays referral-gated** with a valid referral/invite.
- Applications do not create a `User` and do not issue a session. They record a `PendingSignup`
  row for admin review. Do not change the Prisma schema.

**Required changes:**
1. Add a public `/apply` page with a redesigned, honest application form: email (required), name
   (optional), “Why do you need MainStreet Shield?” (required, reasonable min/max), submit +
   clear success state (“Application received — we review and reply by email”). No password field.
   Match the existing design system, accessible labels, dark/light, reduced motion.
2. Add `POST /api/auth/apply`:
   - JSON/form body, Zod validation, rate-limited.
   - Upsert `PendingSignup` by email with `status: "pending"`, clear review fields, store `why`.
   - Never create a `User`, never set a referral, never issue a cookie/session.
   - If an account already exists, return a clear 409 telling them to sign in.
   - 201 `{ ok: true }` on success; standard 400/409/429/500 `{ error }` shapes.
3. Landing (`app/client-home-page.tsx`):
   - Every “Request access”/“Apply” link points to `/apply`, not `/signup`.
   - Remove every public `/login` link from the landing page and `/apply` form/page that would
     just bounce. An approved user must arrive via a referral link/cookie as today. Apply copy may
     say “If approved, you will receive an invite/referral; use it to create your account and sign
     in.”
   - Update copy: applications are open; a referral/invite is needed to reach login and to create
     the account. Remove “referral-only / need a referral to apply” copy from the apply section.
4. `/login` and middleware:
   - Restore the referral gate on `/login` in both `app/login/page.tsx` and `middleware.ts`
     (the prior canceled run removed it). Keep `?ref=CODE` handling on `/login` exactly as it was
     before. Login remains referral-only.
   - Keep all app routes (`/dashboard`, `/shield`, `/company`, `/agent`) referral-gated as today.
   - `/signup` stays referral-gated; update its copy to “Create account — invite/referral required”
     and link to `/apply` (public application).
5. Do not break existing `/r/[code]` referral cookie behavior or approved-account login checks.
6. Add an admin-visible applications list only if it fits existing admin patterns cleanly
   (`/dashboard/admin` + `requireAdmin`). It must be read-only or use existing invite APIs; no schema
   changes. If skipped, document that applications land in `PendingSignup` for existing admin tooling.

## Verification (agent must run)

- `npx tsc --noEmit` → 0 errors.
- `npm run build` → exit 0.
- `npx tsx --test tests/terminal-service.test.ts tests/terminal-hardening.test.ts` → all pass.
- If pure helpers are added, add focused tests for prompt formatting and tool-output normalization.
- Manually inspect source for: no full-transcript work per keystroke, no eager JSON.stringify in
  collapsed ToolCard, no old feed replay on new terminal, no `w-4` collapsed sliver, `/apply`
  public, and `/login` + `/signup` still referral-gated.

## Handoff output

Return a concise report with:
- files changed and why
- exact commands/results for the gates
- any residual risk or unverified behavior (especially authenticated browser flows)
- confirmation that nothing was deployed/committed/pushed and no schema/protected files changed
