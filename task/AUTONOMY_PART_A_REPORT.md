# Part A Report — Persist the autonomy setting + Settings toggle

## Status
Complete (checkpoint written). Build + tsc clean; runtime test deferred (no test DB locally).

## What changed
- `prisma/schema.prisma` — added `autonomousEnabled Boolean @default(false)` to `UserSettings`.
- `prisma/migrations/20261211075633_add_autonomous_enabled/migration.sql` — new migration:
  `ALTER TABLE "UserSettings" ADD COLUMN "autonomousEnabled" BOOLEAN NOT NULL DEFAULT false;`
- `lib/settings.ts` — added `autonomousEnabled: boolean` to `UserClineSettings`; `getUserSettings` selects it (default `false`); `saveUserSettings` persists it only when provided.
- `app/api/settings/cline/route.ts` — added `autonomousEnabled: z.boolean().optional()` to Zod schema; GET returns it; POST persists it.
- `components/autonomy-toggle.tsx` (new) — labelled switch with optimistic local state, inline error, "Saving…"/"Saved." status. Copy per spec (title "Agent autonomy", ON/OFF descriptions, hard-stop warning).
- `app/settings/page.tsx` — renders `AutonomyToggle` in a new **Agent Autonomy** section (shown for `tier >= "3"`), near the Cline settings card; GET now reads settings and passes them to `ClineSettingsCard` too.
- `tests/autonomy-settings.test.ts` (new) — default false, round-trip true→false, preserve-when-not-provided, owner-scoping. Written per repo DB-test convention.

## Commands + results
| Command | Result |
|---------|--------|
| `npx prisma generate` | success |
| `npx tsc --noEmit` | clean (exit 0) |
| `npm run build` | success |
| `npx tsx --test tests/autonomy-settings.test.ts` | **skipped at runtime** — `DATABASE_URL` not set locally (`database not available`). tsc type-checks clean. Matches spec: DB tests only if a test DB is available. Operator must run against a test DB before merge. |

## Risks
1. **Migration not applied.** `npx prisma migrate deploy` must be run by the operator on the VPS after a DB backup. Not run here (per spec).
2. **deploy.yml not modified.** Operator decision whether to add a guarded migrate step (raised, not done).
3. **Toggle uses optimistic local state** that reverts on save failure; server is source of truth.
4. **Autonomy section gated to tier >= "3"** — verify this matches intended rollout.
5. No `.env`/secrets touched.

## Operator must verify
- Migration applied on the VPS (`npx prisma migrate deploy`) after a DB backup.
- Toggle persists across reload, defaults OFF, owner-scoped (per user).
- `npx prisma migrate deploy` location: VPS running `mainstreet-shield`.
- DB-backed test passes against a test DB before merge.

## Next Part
Part B — Notifications: API (`/api/notifications`, `/api/notifications/[id]/read`), top-bar bell, notifications page, nav item, deep links.
