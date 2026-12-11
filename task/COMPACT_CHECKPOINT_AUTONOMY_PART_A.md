# Compact Checkpoint — Part A (autonomy toggle persistence + UI)

## Status
PART A COMPLETE — awaiting operator. Do NOT start Part B until operator says "continue".

## Files touched
- `prisma/schema.prisma` — added `autonomousEnabled Boolean @default(false)` to `UserSettings`
- `prisma/migrations/20261211075633_add_autonomous_enabled/migration.sql` (NEW) — `ALTER TABLE ... ADD COLUMN ...`
- `lib/settings.ts` — interface + getUserSettings + saveUserSettings support `autonomousEnabled`
- `app/api/settings/cline/route.ts` — Zod field + GET return + POST persist
- `components/autonomy-toggle.tsx` (NEW) — optimistic toggle client component
- `app/settings/page.tsx` — renders AutonomyToggle in new Agent Autonomy section (tier >= "3")
- `tests/autonomy-settings.test.ts` (NEW) — settings mapping tests (DB-backed)
- `task/AUTONOMY_PART_A_REPORT.md` (NEW)
- `task/COMPACT_CHECKPOINT_AUTONOMY_PART_A.md` (NEW)

## Tests / commands
- `npx tsc --noEmit` — clean (exit 0)
- `npm run build` — success
- `npx tsx --test tests/autonomy-settings.test.ts` — **not runnable locally** (no `DATABASE_URL`, no test DB). Type-checks clean. Must run against a test DB before merge.
- Migration NOT applied to production. Operator must run `npx prisma migrate deploy` on VPS after DB backup.
- `deploy.yml` NOT modified (operator decision, raised in report).

## Open questions
- Is the `tier >= "3"` gate correct for the Autonomy section visibility?
- Does operator want `npx prisma migrate deploy` added to `.github/workflows/deploy.yml` (Option 2) or run manually on VPS (Option 1)?

## Exact next Part
**Part B** — Notifications: `app/api/notifications/route.ts`, `app/api/notifications/[id]/read/route.ts`, `components/notifications-bell.tsx`, `app/dashboard/notifications/page.tsx`, `components/app-shell/top-bar.tsx` (bell), `components/app-shell/nav-config.ts` (Notifications item). Deep-link format per spec.
