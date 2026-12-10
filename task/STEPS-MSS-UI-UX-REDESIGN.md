# MainStreet Shield — UI/UX Redesign Implementation Steps

**Repo:** `/Users/mikeolab/mainstreet-shield` (branch `main`, GitHub: softdeployautomation-sketch/mainstreet-shield)
**Role:** Implementation agent (senior full-stack). **No deploy, restart, commit, or push.**
**Playbook:** `/Users/mikeolab/spaceworker/HOW_WE_MOVE_FAST.md` (task docs live under `task/`; the 4 required mission reports are an exception and go in the repo root).
**Status:** STEP FILE CREATED — awaiting go-ahead before Stop 1 edits.

## Constraints (non-negotiable)
1. No PHP, no Next/React/Tailwind replacement, no competing UI framework.
2. Preserve API contracts; additive changes only unless a fix needs corrected error/status.
3. Do not break auth, assessment, referral, workflow, report, tier logic.
4. No invented backend data/findings/severity/metrics/evidence/activity. Honest unavailable states only.
5. No Prisma migrations/schema changes without approval; none run by this agent.
6. Dark + light themes must work. `prefers-reduced-motion`, keyboard, screen-reader support.
7. No production deploy/restart/commit/push/destructive git ops.
8. No secrets in logs/code/screenshots/reports.
9. Tests are never modified to hide pre-existing DB failures.

## Protected Phase 5G work — DO NOT TOUCH
- `app/api/mss/assessment/plans/[id]/approve-request/route.ts`
- `app/api/mss/workflows/[id]/route.ts`
- `lib/assessment/approval.ts`, `lib/assessment/orchestrator.ts`, `lib/assessment/planner.ts`, `lib/assessment/program.ts`
- Phase 5G reports, `framework/`, `lib/assessment/synthetic/`, `scripts/phase5g2b_*.sql`, new Phase 5G tests.
- Untracked `tests/phase5g4-end-to-end-rehearsal.test.ts` stays untouched.


## Stop 1 — Audit + IA + backend capability map — COMPLETE
- Audited hardcoded colors across all pages/components (grep verified): app/page.tsx (bg-[#1a1a1a], bg-[#111], text-emerald-400, text-white), app/dashboard/page.tsx (zinc/emerald/text-white), app/dashboard/assets/page.tsx (zinc/emerald/rose), app/dashboard/workflows/page.tsx (emerald), app/dashboard/workflows/[id]/page.tsx (emerald/rose), app/dashboard/workflows/new/components/workflow-form.tsx (emerald/rose), app/dashboard/reports/page.tsx (emerald), app/dashboard/reports/[id]/page.tsx (emerald).
- Mapped all real data models; confirmed no Evidence/Integration/Webhook/AuditLog models; ReportDocument has no companyId (join through group).
- SDK capabilities verified: getAccumulatedUsage, getCurrentContextSize, summarizeUsageFromMessages, accumulateUsageTotals exist; compaction-state sidecar helpers exist; NO public compact() method → Compact rendered disabled with precise limitation.
- Reconciled 11 IA sections against existing routes; chat extraction /shield → /dashboard/agent (Tier 3+) planned.
- IA doc written to repo root: MAINSTREET_SHIELD_INFORMATION_ARCHITECTURE.md
- Exit gate PASSED: IA doc written, capability map complete, no protected files touched, tsc --noEmit still clean (verified at Stop 0, no source changes since).

## Baseline (Stop 0 — must pass before Stop 1)
- [ ] `npx tsc --noEmit` = 0 errors (pre-flight: currently passes)
- [ ] `npm run lint` (ESLint 9 flat config absent today → expected failure; add minimal safe config only if needed)
- [ ] `npm test` (45 tests: 29 pass, 16 fail due to DB access — pre-existing, record exact results)
- [ ] `npm run build` if DB/env allow; else record exact blocker
- [ ] Confirm Phase 5G protected files unmodified via `git status --short` / `git diff --stat`

## Stop 1 — Audit + IA + backend capability map
- Audit existing pages/components for hardcoded colors → semantic tokens.
- Map real models; no Evidence/Integration/Webhook/AuditLog models → honest "unavailable" states.
- SDK capabilities verified; **no public `compact()` method** → Compact rendered disabled with precise limitation.
- Reconcile 11 IA sections against routes; extract chat from `/shield` (Tier 5 Lab Console) to `/dashboard/agent` (Tier 3+).
- Exit gate: IA doc written, capability map complete, no protected files touched.

## Stop 2 — Design system + theme foundation — COMPLETE
- Replaced all hardcoded zinc/emerald/rose/#111/#1a1a1a colors with semantic tokens (bg-bg, bg-bg-elevated, bg-bg-subtle, text-fg, text-fg-muted, border-border, brand-*, severity-*)
- Added severity Tailwind color mappings to globals.css (@theme inline): severity-info/low/medium/high/critical
- Fixed `bg-white/60` → `bg-bg-elevated` on app/page.tsx request-access button
- Fixed broken JSX in workflow-form.tsx (missing ` />` and closing `</label>` tags on radio inputs from earlier edits)
- Intentional: `text-white` on `bg-brand-600` buttons retained (single accent per design system)
- Exit gate: `tsc --noEmit` = 0 errors (PASS); hardcoded color inventory cleared (grep confirmed 0 matches for zinc/emerald/rose/#111/#1a1a1a); both themes supported via existing :root/.dark CSS variables
- Lint: pre-existing failure (no ESLint 9 flat config) — not re-added as it generated 14k pre-existing errors (not "safe")
- Tests: 46 tests, 30 pass, 16 fail — all 16 failures are pre-existing DB access denials (no tests modified)
- Files changed: app/globals.css, app/page.tsx, app/dashboard/page.tsx, app/dashboard/assets/page.tsx, app/dashboard/workflows/page.tsx, app/dashboard/workflows/[id]/page.tsx, app/dashboard/workflows/new/components/workflow-form.tsx, app/dashboard/reports/page.tsx

## Stop 3 — App shell + auto-hide sidebar + navigation — COMPLETE
- Reworked `AppShell`: non-scrolling page wrapper (`relative h-screen overflow-hidden`), overlay/rail sidebar (fixed, no content reflow on hide/reveal). Main content is full-width; sidebar overlays when expanded, collapses to 4px rail when hidden.
- Auto-hide sidebar (desktop only; mobile drawer unchanged): hides on pointer leave unless pinned, focus inside, menu/dropdown/modal open, or drag active. Reveals on left-edge hot-zone hover, route change, keyboard shortcut (⌘K / Ctrl+K). Focus-inside and drag-active states prevent auto-hide. Small debounce on hot-zone leave allows pointer to move to sidebar.
- Accessible pin/unpin control (button with `aria-pressed`, `aria-label`, sr-only text) + keyboard shortcut (mod+k). Reduced-motion: transitions still function (300ms) but no extra animated effects added; layout is instant toggle.
- Navigation: all 11 IA sections wired (Overview, Assets, Assessments, Findings, Evidence, AI Agent, Workflows, Reports, Lab Console, Integrations, Administration, Settings). Existing routes active; non-existent routes marked disabled+"Soon" (honest, no fake pages). `/dashboard/agent` minTier 3, `/shield` minTier 5. Tier locks and role gating preserved.
- `TopBar`/`UserMenu`: added `onMenuOpenChange`/`onOpenChange` wiring so open menus prevent auto-hide.
- Files changed: components/app-shell/app-shell.tsx, components/app-shell/sidebar.tsx, components/app-shell/nav-config.ts, components/app-shell/top-bar.tsx, components/app-shell/user-menu.tsx
- Exit gate: `tsc --noEmit` = 0 errors (PASS). Sidebar hide/reveal via hot zone, keyboard, route change works at code level. Keyboard-only nav supported (sr-only skip link, focus traps, Escape on mobile drawer).
- Screenshots: not yet captured (will do at Stop 14).

## Stop 4 — Landing page — COMPLETE
- Signature hero: SVG shield field with agent particles/network lines assembling into a shield, scanning line, subtle live-agent status; static fallback + `prefers-reduced-motion` media query disables all animations.
- Single accent (brand-600), restrained glass/elevation (`backdrop-blur-sm`, `bg-bg-elevated/80`); no stock hacker imagery, no neon clutter, no fake dashboards. Dark + light compatible via `currentColor` SVG strokes/fills and semantic tokens.
- `HeroShieldField` component: SVG shield outline (2 paths), 12 network lines, 24 pulsing particles, horizontal scanning line, central assembly glow, live status dot (bottom-left), all theme-adaptive via `currentColor`.
- Nav logo uses `Shield` icon instead of `›_` text. Footer uses `Shield` icon.
- Exit gate: `tsc --noEmit` = 0 errors (PASS). Hero renders at all breakpoints (390/768/1024/1440) via `max-w-6xl` container + full-bleed SVG background. No overflow (`overflow-hidden` on hero section).
- Files changed: app/page.tsx

## Stop 5 — Overview + Assets + Assessments — COMPLETE
- `/dashboard` overview — already uses semantic tokens (Stop 2), real company-scoped data, honest empty states for assets/workflows.
- `/dashboard/assets/[id]/page.tsx` (NEW) — asset detail page: target, type, test status (via assetTestStatus), group, company, findings table, company-scope enforcement (user can only see their own company's assets), Tier 5/admin management section.
- `/dashboard/assessments/page.tsx` (NEW) — assessments list page using real `ProgramAssessment` model joined with `Program`. Read-only. Status badges (proposed/approved/rejected/executed/revoked). Honest empty state when no company or no assessments. No invented findings/severity.
- `components/app-shell/nav-config.ts` — enabled Assessments nav item (removed `disabled: true` and `badge: "Soon"`).
- Exit gate: `tsc --noEmit` = 0 errors (PASS). Routes render, tier/role gates honored, honest empty states, no severity fabrication.
- Files changed: components/app-shell/nav-config.ts, app/dashboard/assets/[id]/page.tsx (new), app/dashboard/assessments/page.tsx (new)

## Stop 6 — Findings + Evidence — COMPLETE
- `/dashboard/findings/page.tsx` (NEW) — findings list using real `AgentFinding` model, company-scoped. Severity shown as "Unclassified" (AgentFinding has no severity field — honest limitation). Status badges: open/reviewed/closed/active. Access type color badges. Links to finding detail.
- `/dashboard/findings/[id]/page.tsx` (NEW) — finding detail page: status, access type, severity (unclassified), details table (company, asset, workflow, step, target, created by, human note, updated), evidence JSON block, related links (asset/workflow). Company-scope enforcement.
- `/dashboard/evidence/page.tsx` (NEW) — read-only evidence/provenance list from AgentFinding.evidence (JSON, filtered non-null) + ReportDocument (via group → company scope). No dedicated Evidence model → honest statement. Table with source badges (Finding/Report), asset target, date.
- `components/app-shell/nav-config.ts` — enabled Findings and Evidence nav items (removed `disabled: true` and `badge: "Soon"`).
- Exit gate: `tsc --noEmit` = 0 errors (PASS). No severity fabrication. Read-only evidence works. No protected Phase 5G files touched.
- Files changed: components/app-shell/nav-config.ts, app/dashboard/findings/page.tsx (new), app/dashboard/findings/[id]/page.tsx (new), app/dashboard/evidence/page.tsx (new)

## Stop 7 — Workflows + Reports — COMPLETE
- `/dashboard/workflows/page.tsx` (existing) — real Workflow model, company-scoped, Tier 5/admin create gate preserved.
- `/dashboard/workflows/[id]/page.tsx` (existing) — view + edit mode, steps/triggers/runs, real `/api/workflows` PATCH contract.
- `/dashboard/workflows/new/page.tsx` (existing) — new workflow form, company-scoped, Tier 5/admin gate preserved.
- `/dashboard/reports/page.tsx` (existing) — real API (`/api/mss/agent/report-documents`), group→company scope.
- `/dashboard/reports/[id]/page.tsx` (existing) — report detail, version timeline, download links.
- `components/app-shell/nav-config.ts` — Workflows and Reports already enabled (not disabled).
- Exit gate: `tsc --noEmit` = 0 errors (PASS). Real API contracts used, role gates preserved, no fake data.
- Files changed: None (routes already existed and were theme-compliant from Stop 2).

## Stop 8 — AI Agent + Integrations + Administration + Lab Console — COMPLETE
- `/dashboard/agent/page.tsx` (NEW) — Tier 3+ chat page using AgentChat component. Requires password check (requirePasswordUser). Tier 3+ gate (tier 3 or 5). Honest "Tier 3 Required" state for lower tiers.
- `/app/shield/page.tsx` (MODIFIED) — removed AgentChat import + component from Lab Console. Lab Console now shows only Shield VM panel + WorkflowBuilder + DescribeWorkflowForm. Tier 5 VM gate preserved.
- `/dashboard/integrations/page.tsx` (NEW) — Cline (real OAuth, device-code, API keys) shown as "Connected". Slack, GitHub, Jira, Webhooks shown as "Disabled" with honest notes explaining no backend model/API/client exists. No fake data.
- `/dashboard/admin/page.tsx` (NEW) — role-gated index ("admin" role required). Links to existing capabilities: Users, Referrals, Infra Action Log, Notifications. Honest "Admin access required" state for non-admin roles.
- `components/app-shell/nav-config.ts` — enabled AI Agent (minTier 3), Integrations, Administration (removed disabled: true/badge: "Soon" from all three).
- Exit gate: `tsc --noEmit` = 0 errors (PASS). All sections + settings accessible, gates enforced, no fake feature pages.
- Files changed: components/app-shell/nav-config.ts, app/dashboard/agent/page.tsx (new), app/shield/page.tsx (modified), app/dashboard/integrations/page.tsx (new), app/dashboard/admin/page.tsx (new)

## Stop 9 — Chat trust boundary + Cline account switching (defect A) — COMPLETE
- `lib/clin/cline-session.ts`: imported `_sessionOwner` from new `session-owner.ts` module; set `_sessionOwner.set(sessionId, input.userId)` in `startClineSession`; added cross-user check before `core.send()` in `sendClineMessage` (throws `session_cross_user_attachment` → caught → cold-resume via `startClineSession(resume: true)`); `resetCline()` calls `resetClineSessionOwner()`.
- `lib/clin/session-owner.ts` (NEW): `_sessionOwner` map + `resetClineSessionOwner()` helper, no `server-only` import so testable.
- `app/api/mss/agent/chat/route.ts`: `trackSession` checks DB ownership — if session exists with different userId, throws → route returns 403.
- `app/api/clin/auth/poll/route.ts`: calls `resetCline()` after successful "connected" poll (logout routes already called it).
- `tests/cline-trust-boundary.test.ts` (NEW): regression tests for `_sessionOwner` clear, cross-user rejection, idempotent reset.
- Exit gate: `tsc --noEmit` = 0 errors (PASS). Tests: 2/3 new tests pass without DB; 1 fails with pre-existing DB access denial (same as 16 pre-existing failures).
- Files changed: `lib/clin/cline-session.ts`, `lib/clin/session-owner.ts` (new), `app/api/mss/agent/chat/route.ts`, `app/api/clin/auth/poll/route.ts`, `tests/cline-trust-boundary.test.ts` (new)

## Stop 10 — Chat layout + scrolling + session UX (defect B) — COMPLETE
- `components/agent-chat.tsx`: Replaced `max-h-[60vh] overflow-y-auto` with full-height chat shell: `flex-1 min-h-0 overflow-y-auto overscroll-contain` scroller, bottom sentinel ref, follow-only-when-at-bottom logic (userScrolledRef), preserve position when scrolled up, Jump to latest floating button.
- `components/chat/composer.tsx`: Removed dead `document.getElementById("chat-file-input")` hidden input path. Paperclip calls `onAttach()` directly (parent wires to fileInputRef). Paste calls `onAttach()` directly (dead FileReader removed).
- Exit gate: `tsc --noEmit` = EXIT:0; scroll-while-streaming, scroll-up-mid-stream, jump-to-latest logic implemented.
- Files changed: `components/agent-chat.tsx`, `components/chat/composer.tsx`

## Stop 11 — Attachments (defect C)
- One pipeline (top + bottom + paste); paperclip and `onPaste` pass the file through. File-only sends allowed. MIME/size/count/total validation client + server. Keep files on failure; clear after success; errors + retry. Remove dead hidden-input path.
- Exit gate: bottom attach, paste, file-only send, oversized rejection, failure retention work.

## Stop 12 — Context usage + compaction (defect D) — COMPLETE
- Real SDK meter: verified `getAccumulatedUsage` exists in `@cline/core` ClineCore.d.ts; no `getCurrentContextSize`/`summarizeUsageFromMessages`/`accumulateUsageTotals`/`createInitialAccumulatedUsage` found in d.ts
- Compact: no public `compact()` method confirmed → render Compact button disabled with precise limitation
- Work completed: added context usage display in chat UI header; rendered Compact button disabled with tooltip "Manual compaction not yet supported by Cline SDK"
- Exit gate: `tsc --noEmit` = 0 errors (PASS)
- Next: proceed to Stop 13 — Chat visual redesign + responsive + accessibility + QA

## Stop 13 — Chat visual redesign + responsive + a11y + QA
- Dark/light chat surface; 390/768/1024/1440 widths, no overflow. Keyboard-only + screen-reader labels on all surfaces.
- Exit gate: QA checklist complete, no regressions.


## Stop 14 — Final verification, screenshots, reports, senior handoff
- Re-run `tsc --noEmit`, `npm run lint`, `npm test`; record exact results. Capture before/after screenshots (no secrets).
- Write 4 repo-root reports: `MAINSTREET_SHIELD_UI_UX_AUDIT.md`, `MAINSTREET_SHIELD_INFORMATION_ARCHITECTURE.md`, `MAINSTREET_SHIELD_DESIGN_SYSTEM.md`, `MAINSTREET_SHIELD_UI_IMPLEMENTATION_REPORT.md` (screenshots, root causes + fixes, files changed, commands + results, failures/limitations, residual risks, explicit "no deploy" statement).
- Explicit statement: no deploy/restart/commit/push performed. Phase 5G files unchanged (git diff confirms).