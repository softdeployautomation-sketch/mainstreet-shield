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

## Stop 2 — Design system + theme foundation
- Extend globals.css semantic tokens; replace hardcoded zinc/emerald/rose/white/#111.
- Verify dark + light rendering; check `app/layout.tsx` theme init (`localStorage["ms-theme"]`, dark default).
- Exit gate: `tsc --noEmit` clean; light/dark check on landing + dashboard shell.

## Stop 3 — App shell + auto-hide sidebar + navigation
- Rework `AppShell`: non-scrolling page wrapper, overlay/rail sidebar (no content reflow on hide/reveal).
- Auto-hide sidebar (desktop only; mobile drawer unchanged): hide on pointer leave unless pinned, focus inside, menu/dropdown/modal open, or drag active. Reveal on left-edge hot-zone entry, scroll intent toward edge, keyboard shortcut, route change.
- Accessible pin/unpin control + keyboard shortcut; reduced-motion removes nonessential sliding; active states, tier locks, role gating, sign-out preserved.
- Navigation: 11 IA sections wired with real routes; disabled items honest; `/dashboard/agent` Tier 3+, `/shield` Tier 5 Lab Console.
- Exit gate: sidebar hide/reveal works, keyboard-only nav works, no content reflow, `tsc --noEmit` clean.

## Stop 4 — Landing page
- Signature hero: SVG/canvas shield field with agent particles/network lines assembling into a shield, scanning line, subtle live-agent status; static fallback + `prefers-reduced-motion`.
- Single accent, restrained glass/elevation; no stock hacker imagery, no neon clutter, no fake dashboards. Dark + light compatible.
- Exit gate: hero renders in both themes at 390/768/1024/1440, no overflow.

## Stop 5 — Overview + Assets + Assessments
- `/dashboard` overview (real company-scoped data). `/dashboard/assets` (+[id]); `assetTestStatus` derived from findings. `/dashboard/assessments` (+[id]) read-only, no invented findings.
- Exit gate: routes render, tier/role gates honored, honest empty states.

## Stop 6 — Findings + Evidence
- `/dashboard/findings` (+[id]): AgentFinding has no severity → honest "unclassified"; status open/reviewed/closed/active.
- `/dashboard/evidence` (+[id]): read-only provenance from AgentFinding.evidence + ReportDocument (join via group → company).
- Exit gate: no severity fabrication, read-only evidence works.

## Stop 7 — Workflows + Reports
- `/dashboard/workflows` (+`/new`, +`/[id]`) with real Workflow/WorkflowStep/WorkflowRun models. `/dashboard/reports` (+[id]) via group/company scope.
- Exit gate: routes render, creation uses real API contracts only.

## Stop 8 — AI Agent + Integrations + Administration + Lab Console
- `/dashboard/agent` (Tier 3+) chat page. `/dashboard/integrations` (Cline only; others disabled honestly). `/dashboard/admin` (role-gated index to existing capabilities). `/shield` stays Lab Console (Tier 5 VM), chat removed from there. Settings reachable.
- Exit gate: all sections + settings accessible, gates enforced, no fake feature pages.

## Stop 9 — Chat trust boundary + Cline account switching (defect A)
- `lib/clin/cline-session.ts`: credential identity/fingerprint check before `core.send()`; on mismatch abort stale session, cold-resume with current credentials, or return clear re-auth/new-chat state.
- Reset ClineCore singleton (`resetCline()`) after successful device-auth connect/poll AND on logout.
- `trackSession` ownership check before upsert; `sendClineMessage` validates session ownership + provider identity.
- Add regression tests for A→B switch, cross-user session ID attempt, post-connect reset.
- Exit gate: `tsc --noEmit` clean; new tests pass.

## Stop 10 — Chat layout + scrolling + session UX (defect B)
- Full-height chat shell: non-scrolling wrapper, `flex-1 min-h-0 overflow-y-auto overscroll-contain` scroller, composer outside scroller, bottom sentinel, follow-only-at-bottom, jump-to-latest.
- Exit gate: scroll-while-streaming, scroll-up-mid-stream, jump-to-latest, refresh mid-turn behave.

## Stop 11 — Attachments (defect C)
- One pipeline (top + bottom + paste); paperclip and `onPaste` pass the file through. File-only sends allowed. MIME/size/count/total validation client + server. Keep files on failure; clear after success; errors + retry. Remove dead hidden-input path.
- Exit gate: bottom attach, paste, file-only send, oversized rejection, failure retention work.

## Stop 12 — Context usage + compaction (defect D)
- Real SDK meter: `getAccumulatedUsage`, `getCurrentContextSize`, `summarizeUsageFromMessages`, `accumulateUsageTotals`. No faked counts.
- Compact: no public trigger → disabled with precise limitation.
- Exit gate: meter values real; compact UI honest.

## Stop 13 — Chat visual redesign + responsive + a11y + QA
- Dark/light chat surface; 390/768/1024/1440 widths, no overflow. Keyboard-only + screen-reader labels on all surfaces.
- Exit gate: QA checklist complete, no regressions.

## Stop 14 — Final verification, screenshots, reports, senior handoff
- Re-run `tsc --noEmit`, `npm run lint`, `npm test`; record exact results. Capture before/after screenshots (no secrets).
- Write 4 repo-root reports: `MAINSTREET_SHIELD_UI_UX_AUDIT.md`, `MAINSTREET_SHIELD_INFORMATION_ARCHITECTURE.md`, `MAINSTREET_SHIELD_DESIGN_SYSTEM.md`, `MAINSTREET_SHIELD_UI_IMPLEMENTATION_REPORT.md` (screenshots, root causes + fixes, files changed, commands + results, failures/limitations, residual risks, explicit "no deploy" statement).
- Explicit statement: no deploy/restart/commit/push performed. Phase 5G files unchanged (git diff confirms).