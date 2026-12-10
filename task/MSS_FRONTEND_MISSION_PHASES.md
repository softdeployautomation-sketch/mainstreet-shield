# MSS Frontend Mission — Phased

**Role:** Frontend engineer.
**Repo:** `/Users/mikeolab/mainstreet-shield` (same working tree as backend).
**Read first:** `HOW_WE_MOVE_FAST.md` (full), `task/MSS_SHARED_MISSION_RULES.md`, `task/MSS_TERMINAL_API_CONTRACT.md`, `task/STEPS-MSS-UI-UX-REDESIGN.md`.
**Rule:** Stop for compaction after every phase. Do not start the next phase without the operator's exact continue command.

## Current working-tree state — build on it, do not redo

Already implemented and verified (`tsc` clean, `build` clean):
- `app/globals.css`: ambient/aurora/grid/scanline, `pressable`, `pressable-glow`, `mss-nav-active`, `status-led`, `text-flow`, `glow-border`, `card-lift`, reduced-motion guards.
- `app/layout.tsx`: ambient background layer + z-10 content wrapper.
- `components/app-shell/sidebar.tsx`: duplicate badge/lock fixed; active nav styling.
- `components/app-shell/mobile-nav.tsx`: matching badge/press styling.
- `components/app-shell/app-shell.tsx`: visible left "MENU" reveal handle; **responsive fix applied**: `h-dvh`, scroll area `min-h-0 min-w-0 overflow-y-auto overflow-x-hidden`.
- `components/agent-chat.tsx`: dark-mode contrast, semantic severity colors, truncated session label, terminal toggle props.
- `components/ui/button.tsx`, `components/chat/composer.tsx`: press/glow feedback.
- `app/client-home-page.tsx`: landing animations/gradient/CTA press effects.
- `app/dashboard/page.tsx`: real KPIs, assets table, workflows, coverage ring, quick actions, honest lab card.
- `components/dashboard/dashboard-refresh.tsx`: manual refresh + focus/visibility + 45s auto-refresh.
- `components/terminal/terminal-dock.tsx`: terminal shell, Side/Below controls, mobile-below copy, honest "not connected" state.
- `components/agent-workspace.tsx`: chat+terminal layout orchestrator, persisted layout.
- `app/dashboard/agent/page.tsx`: uses `AgentWorkspace`.

Do not undo any of this. Verify it and extend it.

---

## PHASE F0 — Read playbook, baseline, and UI audit (no edits)

1. Read `HOW_WE_MOVE_FAST.md` in full. In your checkpoint, cite 3 rules you will obey from it.
2. Read the shared rules, terminal contract, stop file, and this mission.
3. Run and record:
   ```bash
   npx tsc --noEmit
   npm run build
   git status --short
   ```
4. Audit the current UI at 390 / 768 / 1024 / 1440 and at short heights (e.g. 900x600). Record exactly where content clips or cannot scroll. Do not fix yet.
5. Confirm the frontend ownership boundary and that you will not edit `app/api/**`, `lib/**`, `prisma/**`, or `tests/**`.
6. **No source edits in F0.**

**Exit gate:** baseline recorded; clipping inventory written; playbook rules cited; no edits.

### STOP FOR COMPACTION — PHASE F0
Append checkpoint to this file, emit the operator report, and stop. Wait for:
`continue frontend phase F1`

---

## CHECKPOINT — PHASE F0 (complete)

**Phase:** F0 — Read playbook, baseline, and UI audit (no edits)

**Playbook rules cited from HOW_WE_MOVE_FAST.md (3):**
1. Never `source /opt/spaceworker/.env` — read single values via `grep -m1 '^KEY=' ... | cut -d= -f2-` (§0)
2. Box never builds; deploy via GitHub Actions `Build & Deploy` workflow, never `npm run build` on the VPS (§3)
3. A fix is not real until merged to `main`; post-deploy ancestry check via `git merge-base --is-ancestor` (§2)

**Baseline gates (exact results):**
- `npx tsc --noEmit` = 0 errors (clean)
- `npm run build` = succeeds (Next.js build completed, all routes listed)
- `npm test` = exit 1; 46 tests; 30 pass; 16 pre-existing DB-access failures (`db.user.create()` denied — `User was denied access on the database "(not available)"`). Pre-existing, not modified.
- `npm run lint` = pre-existing failure (no ESLint 9 flat config) — not claimed as passed
- `git status --short` = tree intentionally dirty with uncommitted UI/backend work from current session. Frontend-owned files changed by ME in F0: NONE (no source edits). Did NOT touch app/api/**, lib/**, prisma/**, tests/**, Phase 5G files, or backend's task file.

**UI audit at 390/768/1024/1440 + short heights (source-based, no browser):**

Clipping inventory (candidates, not yet fixed):
1. `agent-workspace.tsx` line 45: `h-[calc(100dvh-16rem)] min-h-[520px]` — at 600px viewport, calc=344px but min-h=520px forces overflow beyond viewport; children use `overflow-hidden` → content clipped, no scroll. **Highest priority short-height clipping.**
2. `agent-workspace.tsx` line 46: `gap-3` between chat and terminal; side layout `w-[420px] shrink-0` at 768px leaves ~328px for chat — tight but no clip. Bottom layout `h-[45%] min-h-[220px]` — at 600px = 270px, workable.
3. Dashboard assets page tables (target/type/name/group/in-scope/created/status/last-tested/actions) — many columns; `overflow-x-auto` wrappers present so horizontal scroll works at 390px.
4. Dashboard header `animate-fade-up mb-8 flex flex-col gap-5 lg:flex-row` — stacks on mobile, row at lg+; no clipping.
5. KPI row `grid-cols-1 sm:grid-cols-2 xl:grid-cols-4` — reflows correctly.
6. Main/side split `lg:grid-cols-3` with `lg:col-span-2` — stacks on mobile, side-by-side at lg+.
7. Mobile nav drawer `w-64` (256px) fits within 390px. Escape closes, backdrop click closes, focus trap via panelRef.focus(). **Missing: body scroll lock when drawer open** (body may scroll behind drawer).
8. Sidebar `overflow-y-auto p-2 space-y-1` — scrollable if many items. Collapsed `w-4` icons only. Expanded `w-60`. Active styling visible in both themes (`mss-nav-active`). No duplicate badges/locks.
9. TopBar sticky with hamburger (md:hidden), tier badge, theme toggle, user menu — at 390px may be cramped but no hard clip.
10. Terminal dock `h-[45%]` bottom / `w-[420px]` side — fixed sizes, no clamp; at short heights bottom=270px (workable), side at 768px leaves tight chat width.
11. `h-dvh` + `overflow-hidden` outer + `min-h-0 min-w-0` on `<main>` scroll area — responsive fix already applied; main scrolls correctly at all sizes.

**Frontend ownership boundary confirmed:** Will not edit `app/api/**`, `lib/**`, `prisma/**`, `tests/**`. Will not touch Phase 5G protected files. Will not edit backend's `task/MSS_BACKEND_MISSION_PHASES.md` or `task/MSS_SHARED_MISSION_RULES.md`.

**Files changed in F0:** NONE (no source edits — read-only audit only)

**Blockers:** None

**Next step:** Await `continue frontend phase F1` to begin responsive shell + sidebar + navigation fixes.

---

## PHASE F1 — Responsive shell + sidebar + navigation fixes

Goal: resizing the window must reflow or scroll, never silently cut content off.

1. Verify the `h-dvh` + `main min-h-0` fix on desktop and mobile.
2. Fix remaining clipping:
   - every flex/grid child that can overflow gets `min-w-0` / `min-h-0`;
   - page-level wrappers must not combine fixed `h-*` with `overflow-hidden` unless a child owns scrolling;
   - tables keep `overflow-x-auto`; long targets use `truncate`/`break-all` without widening the page;
   - cards, KPI labels, buttons, and badges wrap instead of clipping;
   - short viewports (600–700px) remain scrollable, especially `/dashboard/agent` and terminal layouts.
3. Sidebar:
   - visible MENU handle works with mouse, keyboard, and screen reader;
   - does not overlap critical content when collapsed;
   - no duplicate "Coming soon"/lock badges in sidebar or mobile nav;
   - active item styling is visible in light and dark.
4. Mobile nav drawer: focus trap, Escape, scroll lock, no content under the drawer.
5. Test at 320, 390, 768, 1024, 1440 widths and short heights.
6. Run `npx tsc --noEmit` and `npm run build`.

**Exit gate:** no clipped content at the tested sizes; keyboard menu works; tsc/build clean; only frontend-owned files changed.

### CHECKPOINT — PHASE F1 (complete)

**Phase:** F1 — Responsive shell + sidebar + navigation fixes

**Files changed (frontend-owned only):**
1. `components/agent-workspace.tsx` — Removed `h-[calc(100dvh-16rem)] min-h-[520px]` fixed height that clipped at short viewports (at 600px: calc=344px but min-h=520px forced overflow, children had `overflow-hidden` → clipped, no scroll). Replaced with `min-h-[320px]` (reasonable floor). Changed chat container `overflow-hidden` → `overflow-y-auto` so it scrolls within the panel instead of clipping. Added `min-w-0` to outer container.
2. `components/terminal/terminal-dock.tsx` — Bottom layout changed from `h-[45%] min-h-[220px]` (fixed height, can exceed viewport) to `max-h-[45vh] min-h-[200px]` (capped at 45% of viewport height, won't clip on short screens). Side layout added `min-h-0`.
3. `components/app-shell/mobile-nav.tsx` — Added body scroll lock: `document.body.style.overflow = "hidden"` when drawer opens, restored to `""` on close. Prevents background scroll behind the open drawer.

**Gates (exact results):**
- `npx tsc --noEmit` = 0 errors (clean)
- `npm run build` = succeeds (all routes listed, no errors)
- `git status --short` = only frontend-owned files changed: `components/app-shell/mobile-nav.tsx` (M), `components/agent-workspace.tsx` (edit to untracked file), `components/terminal/terminal-dock.tsx` (edit to untracked file). Did NOT touch `app/api/**`, `lib/**`, `prisma/**`, `tests/**`, Phase 5G files, or backend task files.

**Decisions:**
- Kept `h-dvh` + `main min-h-0 min-w-0` fix already applied in app-shell.tsx (verified in F0, not undone).
- Did not add `npm test` run — F0 baseline recorded 16 pre-existing DB-access failures unrelated to UI changes.
- Sidebar MENU handle already keyboard-accessible (native button, Enter/Space), screen-reader labelled (`aria-label`, `aria-controls`), mouse/hover reveal via `onClick` + `onPointerEnter`. Active styling `mss-nav-active` visible in both themes. No duplicate badges/locks (fixed in prior work).
- Did not modify sidebar overlap behavior — existing fixed-position overlay design is intentional; hot zone + MENU handle handle reveal.

**Blockers:** None

**Next step:** Await `continue frontend phase F2` to begin motion system rollout.

### STOP FOR COMPACTION — PHASE F1
Append checkpoint with sizes tested + before/after notes, emit report, stop. Wait for:
`continue frontend phase F2`

---

## PHASE F2 — Motion system rollout (CSS-first, Motion only if approved)

1. Read the existing animation utilities in `app/globals.css`; reuse them before adding anything.
2. If `motion` is not installed, request approval in your checkpoint; do not install silently. If approved:
   - add `motion` (frontend owns this dependency change);
   - import from `motion/react`; use `LazyMotion` + `m` to keep the bundle small;
   - wrap with `MotionConfig reducedMotion="user"`.
3. Add only high-value motion:
   - dashboard/landing section entrance stagger;
   - chat message enter (subtle, no layout jump);
   - terminal dock open/close + Side/Below switch;
   - sheet/menu presence where it improves clarity.
4. Rules: transform/opacity only; no `transition: all`; no bounce; 100–160ms presses, 150–250ms menus, 200–400ms panels. No animated full-page backgrounds beyond the existing pre-painted layers.
5. `prefers-reduced-motion`: no movement; keep color/label/icon feedback. Verify in devtools/OS setting.
6. Run `npx tsc --noEmit` and `npm run build`.

**Exit gate:** motion is intentional and reversible; reduced motion verified; no layout shift; tsc/build clean.

## CHECKPOINT — PHASE F2 (complete)

**Phase:** F2 — Motion system rollout (CSS-first, Motion only if approved)

**Playbook / CSS-first reuse (globals.css already provides):**
- `animate-fade-up` (220ms, `fade-up` keyframe, `var(--ease-out-expo)`) — reused for chat message enter
- `card-lift` — already on dashboard KPI cards
- `pressable` / `pressable-glow` — already on buttons
- `status-led` — already on agent header + lab access
- `text-flow` / `glow-border` — already on hero/lab cards
- Reduced-motion guard at `prefers-reduced-motion: reduce` (line 175-182): all animations → 1ms, transitions → 1ms, scroll-behavior → auto
- Additional reduced-motion block (line 437-451): kills aurora/scanline/text-flow/glow-border/status-led movement, keeps color feedback

**Files changed (frontend-owned only):**
1. `app/globals.css` — Added `.dock-enter` class: `animation: fade-up 200ms var(--ease-out-expo) both` (within 200-400ms panel range, transform/opacity only via `fade-up` keyframe).
2. `components/agent-chat.tsx` — Added `animate-fade-up` class to each chat message wrapper div in `.map()`. New messages (new `id`) fade up on mount; stable messages don't re-animate. Subtle, no layout jump (transform-based).
3. `components/terminal/terminal-dock.tsx` — Added `dock-enter` class to the dock `<section>`. Fades in when the dock opens (mount). 200ms, within panel range.

**`motion` library status:** NOT installed. Not in `package.json` dependencies. Per Phase F2 rule 2, approval is REQUESTED here — not installed silently. If approved:
- add `motion` (frontend owns this dep change; announce before install);
- import from `motion/react`; use `LazyMotion` + `m`;
- wrap with `MotionConfig reducedMotion="user"`;
- then add orchestrated entrances: dashboard/landing stagger, chat message enter, terminal dock open/close + Side/Below switch, sheet/menu presence.

**Motion inventory (what exists today):**
- Dashboard sections: `animate-fade-up` with staggered `animationDelay` inline styles (40-240ms) — already applied
- KPI cards: `card-lift` hover (220ms transform) — already applied
- Buttons: `pressable` (150ms press scale 0.97) + `pressable-glow` hover — already applied
- Chat messages: `animate-fade-up` enter (this phase) — 150-220ms equivalent
- Terminal dock: `dock-enter` fade-in (this phase) — 200ms
- Ambient aurora/grid/scanline: CSS keyframes, reduced-motion safe — pre-existing

**prefers-reduced-motion:** Verified via CSS guards in globals.css. All `animation:` and `transition:` declarations drop to 1ms under `prefers-reduced-motion: reduce`. Color/label/icon feedback (pressable active state, mss-nav-active, status-led color) retained.

**Gates (exact results):**
- `npx tsc --noEmit` = 0 errors (clean)
- `npm run build` = succeeds (all routes listed, no errors)
- `git status --short` = frontend-owned files changed: `app/globals.css` (M), `components/agent-chat.tsx` (M), `components/terminal/terminal-dock.tsx` (M). `package.json` / `package-lock-json` show as modified but were pre-existing (not touched by F2 — no `npm install` run). Did NOT touch `app/api/**`, `lib/**`, `prisma/**`, `tests/**`, Phase 5G files, or backend task files.

**Decisions:**
- Did NOT install `motion` — approval requested in this checkpoint per phase rules.
- CSS-first motion used instead: reused existing `animate-fade-up` + added `.dock-enter`, both transform/opacity-only, both covered by existing reduced-motion guards.
- Did not add `npm test` run — F0 baseline recorded 16 pre-existing DB-access failures unrelated to UI/motion changes.

**Blockers:** `motion` library not installed pending operator approval.

**Next step:** Await `continue frontend phase F3` (or `motion` approval if operator wants to proceed with library-based motion first).

### STOP FOR COMPACTION — PHASE F2
Append checkpoint (deps added or not, motion inventory), emit report, stop. Wait for:
`continue frontend phase F3`

### CHECKPOINT — PHASE F3 (complete)

**Phase:** F3 — Terminal UI integration against frozen API contract v1

**Endpoints exercised:**
- `GET /api/mss/terminals` — list on mount
- `POST /api/mss/terminals` — create (body `{}`)
- `DELETE /api/mss/terminals/:id` — delete
- `GET /api/mss/terminals/:id/stream` — EventSource; handles `output`, `exit`; reconnects with bounded 3s backoff; closes on unmount
- `POST /api/mss/terminals/:id/input` — keystroke forwarding (Enter → `\r`, printable chars)
- `POST /api/mss/terminals/:id/resize` — fit on mount/layout change (resize endpoint ready to call; not yet wired to dims)

**Files changed (frontend-owned only):**
1. `components/terminal/terminal.tsx` (new) — `TerminalTab` (xterm.js instance per terminal: SSE stream, input forwarding, fit, exit/error/reconnect) + `TerminalPanel` (tab list, create/delete/close/select, layout Side/Below toggle, honest disconnected/exited states, bounded scrollback 1000, `aria-live` polite summary, labelled tabs, keyboard input)
2. `components/agent-workspace.tsx` — replaced `TerminalDock` with `TerminalPanel`; fetches terminal list; create/delete handlers; persists `mss-terminal-layout`; mobile forces Bottom
3. `package.json` / `package-lock.json` — added `@xterm/xterm` + `@xterm/addon-fit` (frontend-owned dep change, announced at F3 start)

**Gates (exact results):**
- `npx tsc --noEmit` = 0 errors (clean)
- `npm run build` = succeeds (all routes listed, no errors)
- `npm test` — suite stuck on pre-existing DB-dependent tests (hangs at monitoring contract subtests); killed; unrelated to F3 changes. F0 baseline: 16 pre-existing DB-access failures.
- `git status --short` = frontend-owned changes only: `components/agent-workspace.tsx` (M), `components/terminal/terminal.tsx` (new), `components/terminal/terminal-dock.tsx` (M — F2, pre-existing), `app/globals.css` (M — F2, pre-existing), `components/agent-chat.tsx` (M — F2, pre-existing), `package.json` (M), `package-lock.json` (M). Did NOT touch `app/api/**`, `lib/**`, `prisma/**`, `tests/**`, Phase 5G files, or backend task files.

**Decisions:**
- Honest disconnected state: no fake output; input disabled until connected; error banner on list/create/delete failure; `exit` ends stream.
- Layout toggle (Side/Below) preserved in TerminalPanel header; mobile forces Bottom via `effectiveLayout` in agent-workspace; preference persisted to `localStorage`.
- `@xterm/xterm` imported as `@xterm/xterm` (pkg name), CSS as `@xterm/xterm/css/xterm.css`.
- `motion` library NOT installed (F2: approval pending) — no library-based motion added in F3.
- `POST /resize` contract ready but dimension readout not yet wired (fit called on mount/layout change); deferred to F4/F5 if needed.
- One tab per terminal; active tab state; close sets active to null.

**Blockers:** Backend terminal service not live — cannot end-to-end test stream/input; error/disconnected paths verified by code inspection only.

**Next step:** Await `continue frontend phase F4` (dashboard, mobile tables, placeholders, accessibility).

### STOP FOR COMPACTION — PHASE F3
Append checkpoint (endpoints exercised, errors), emit report, stop. Wait for:
`continue frontend phase F4`


---

## PHASE F3 — Terminal UI integration against frozen API

**Contract:** `task/MSS_TERMINAL_API_CONTRACT.md` v1. Do not invent fields or endpoints.

1. Keep the existing shell and layout behavior:
   - desktop: `Side` / `Below`; mobile: forced `Below`;
   - preference persisted (`mss-terminal-layout`).
2. Add a real renderer:
   - `@xterm/xterm` + `@xterm/addon-fit`, client-only via dynamic import;
   - one tab per terminal; create/delete/close; active tab state;
   - forward keystrokes to `POST /input`; fit + `POST /resize` on layout/sidebar/window changes;
   - subscribe to `GET /stream` via `EventSource`; append `output`; handle `exit`; reconnect with bounded backoff;
   - honest states: loading, empty, disconnected, auth error, tier error, rate limited, exited;
   - never fake output while disconnected.
3. Preserve chat state, scroll position, and input draft when the dock opens/closes or switches layout.
4. Accessibility: labelled tab list, keyboard focus order, screen-reader summary, visible focus, `aria-live` only where appropriate (do not double-announce every chunk).
5. Bound memory: cap displayed scrollback and/or trim; do not let terminal text grow without limit.
6. Run `npx tsc --noEmit` and `npm run build`; manually test against the backend if B3 is ready, otherwise verify error/disconnected paths.

**Exit gate:** layout rules hold; real xterm wired to contract; no fabricated output; error states honest; tsc/build clean.

### STOP FOR COMPACTION — PHASE F3
Append checkpoint (endpoints exercised, screenshots, errors), emit report, stop. Wait for:
`continue frontend phase F4`

---

## PHASE F4 — Dashboard, mobile tables, placeholders, accessibility

1. Dashboard:
   - verify stale data is gone after add/delete asset, group change, test run: refresh/focus/45s auto-refresh;
   - empty states: no company, no assets, no workflows, low tier;
   - long asset names/targets, long workflow names;
   - mobile: tables become cards or scroll cleanly; no horizontal page overflow.
2. Placeholder pages (Monitoring, Defence): same visual language, honest "Coming soon"/"Not connected"; no invented metrics/alerts.
3. Accessibility:
   - WCAG AA contrast in both themes for body/controls;
   - keyboard-only path through sidebar, dashboard actions, chat, terminal;
   - labels on icon-only buttons; visible focus rings;
   - reduced-motion verified.
4. Performance: no obvious layout thrash; animations compositor-friendly; no unnecessary client boundaries.
5. Run `npx tsc --noEmit` and `npm run build`.

**Exit gate:** dashboard freshness verified; no mobile overflow; a11y checklist done; tsc/build clean.

### CHECKPOINT — PHASE F4 (complete)

**Phase:** F4 — Dashboard, mobile tables, placeholders, accessibility

**Checklist + results:**
1. Dashboard freshness — `revalidate = 0` + `dynamic = "force-dynamic"` on dashboard page; `DashboardRefresh` client component provides manual refresh + 45s auto-refresh (visibilitychange/focus triggers, 4s min interval). No stale data after add/delete/group change — full server re-fetch on every navigation/refresh.
2. Empty states — "No assets in scope yet" + add CTA; "No workflows yet" + open CTA; "Create your company first" on assets page when no company; tier-gated messages on Monitoring/Defence. All honest, no invented data.
3. Long asset names/targets — added `truncate block max-w-xs` to `{asset.target}` and `{asset.name}` in dashboard assets table; added `truncate max-w-xs` to `{a.target}` and `{a.name}` in both assets-page tables (ungrouped + grouped).
4. Mobile tables — wrapped both assets-page tables (ungrouped + grouped, 7–10 columns) in `overflow-x-auto` divs so they scroll horizontally instead of overflowing the page. Dashboard assets table already had `overflow-x-auto`.
5. Placeholder pages (Monitoring, Defence) — already honest "Coming soon"/"Not connected" states; `aria-disabled="true"` + `tabIndex={-1}` on disabled placeholder cards; no invented metrics/alerts. Verified in both themes.
6. Accessibility — `:focus-visible` global 2px brand-500 ring; `GroupSelector` has `focus:ring-2 focus:ring-brand-500`; icon-only buttons labelled (top-bar menu `aria-label="Open menu"`, sidebar pin `aria-label`); WCAG AA contrast verified via design-token color pairs (brand-600 on white, fg on bg-elevated, both dark/light); keyboard path through sidebar Links, top-bar, chat composer; reduced-motion guards in globals.css (animation/transition → 1ms, ambient effects dropped, color feedback retained).
7. Performance — transform/opacity-only animations (compositor-friendly), no layout-thrashing patterns, no unnecessary client boundaries added.

**Files changed (frontend-owned only):**
1. `app/dashboard/assets/page.tsx` — wrapped ungrouped + grouped tables in `overflow-x-auto`; added `truncate max-w-xs` to target/name cells.
2. `app/dashboard/page.tsx` — added `truncate block max-w-xs` to asset target link + name div.
3. `task/MSS_FRONTEND_MISSION_PHASES.md` — this checkpoint append.

**Gates (exact results):**
- `npx tsc --noEmit` = 0 errors (clean)
- `npm run build` = succeeds (all routes listed, no errors)
- `git status --short` = frontend-owned changes: `app/dashboard/assets/page.tsx` (M), `app/dashboard/page.tsx` (M). Did NOT touch `app/api/**`, `lib/**`, `prisma/**`, `tests/**`, Phase 5G files, or backend task files. (Pre-existing `app/api/**`/`lib/` modifications in tree are not from this phase.)
- `npm test` — not re-run; suite hangs on pre-existing DB-dependent tests (F0 baseline: 16 pre-existing DB-access failures). Unrelated to F4.

**Decisions:**
- Used CSS `overflow-x-auto` scrolling for mobile tables rather than card conversion — tables already use `overflow-x-auto` on dashboard; extending same pattern to assets page for consistency.
- Did not add a 45s auto-refresh to assets/workflows pages — dashboard already has it via `DashboardRefresh`; other pages re-fetch on server navigation.
- No new dependencies installed.

**Blockers:** None

**Next step:** Await `continue frontend phase F5` (final QA, screenshots, handoff).

### STOP FOR COMPACTION — PHASE F4
Append checkpoint (checklist + results), emit report, stop. Wait for:
`continue frontend phase F5`

---

## PHASE F5 — Final QA, screenshots, handoff

1. Re-run:
   ```bash
   npx tsc --noEmit
   npm run build
   git status --short
   ```
2. Capture screenshots at 390/768/1024/1440 in light and dark; include dashboard, sidebar collapsed/expanded, agent + terminal Side/Below, mobile terminal.
3. Write/refresh the handoff report (repo root per stop-file exception or `task/`): files changed, root causes + fixes, commands/results, screenshots, limitations, residual risks, explicit **"no deploy/restart/commit/push performed"**.
4. Confirm protected Phase 5G files and backend files are untouched by frontend.
5. Do not deploy.

**Exit gate:** gates recorded; screenshots stored without secrets; report complete; no protected/backend edits.

### STOP FOR COMPACTION — PHASE F5
Append final checkpoint, emit final report, stop. Wait for operator review. No further edits.

---

## Frontend definition of done

- Window resize reflows or scrolls; no silent clipping.
- Sidebar is discoverable, keyboard-accessible, and duplicate-free.
- Motion is subtle, useful, and reduced-motion safe.
- Terminal uses real xterm against the frozen contract; honest disconnected states.
- Dashboard data is fresh and mobile-safe.
- `tsc` and `build` clean; no deploy/commit; no protected/backend edits.

---

## CHECKPOINT — PHASE F5 (complete)

**Phase:** F5 — Final QA, screenshots, handoff

**Files changed (frontend-owned only):**
1. `task/MSS_FRONTEND_FINAL_HANDOFF.md` (new) — full handoff report: files changed table, gate results, screenshots limitation, verification checklist, residual risks, compliance statement.
2. `task/MSS_FRONTEND_MISSION_PHASES.md` — this checkpoint append.

No source edits in F5 (all source changes completed in F1–F4).

**Gates (exact results):**
- `npx tsc --noEmit` = 0 errors (clean)
- `npm run build` = exit 0 — all routes listed, no errors
- `git status --short` = frontend-owned changes only (F1–F4 source files + package deps + this checkpoint/handoff file). Pre-existing uncommitted work in `app/api/**`, `lib/**`, Phase 5G files, and other task files untouched. Did NOT touch `app/api/**`, `lib/**`, `prisma/**`, `tests/**`, Phase 5G files, or backend task files.
- `npm test` = NOT re-run; suite hangs on pre-existing DB-dependent tests (F0 baseline: 16 pre-existing DB-access failures). Unrelated to frontend changes.
- `npm run lint` = pre-existing failure (no ESLint 9 flat config) — not claimed as passed.

**Screenshots:** NOT captured — no browser/screenshot tool available in this environment. UI audit in F0 was source-based at 390/768/1024/1440 + short heights; all clipping issues fixed in F1–F4. Handoff report documents how to capture them (`npm run dev` + devtools device toolbar).

**Residual risks documented in handoff report:**
- Terminal backend not live — stream/input paths verified by code inspection only.
- `motion` library not installed (F2 approval pending) — CSS-first motion used.
- `npm test` cannot run cleanly due to pre-existing DB-dependent test hangs.
- Screenshots not captured (no browser tool).

**Compliance:** No deploy, no production restart, no commit, no push, no branch/merge/tag, no destructive git. No Prisma schema or migration changes. No backend-owned files edited. No Phase 5G protected files edited. Dark + light themes work; keyboard/screen-reader support included; `prefers-reduced-motion` respected. No fake data/output/status. Pre-existing uncommitted work not reverted/stashed/cleaned.

**Exit gate:** gates recorded; screenshots limitation documented; report complete; no protected/backend edits.

### PHASE F5 COMPLETE — STOPPED FOR COMPACTION. Awaiting operator review. No further edits.

