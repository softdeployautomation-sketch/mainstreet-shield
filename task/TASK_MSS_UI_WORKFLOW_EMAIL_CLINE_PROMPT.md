# Cline Task — MSS UI / Workflow / Email Fixes (Staged with Compaction Checkpoints)

**Repo:** `/Users/mikeolab/mainstreet-shield`
**Execution model:** ONE part per session/turn. Every part ends with a hard STOP + a COMPACT CHECKPOINT so the operator can compact context before you continue. Do not start the next part in the same turn.

---

## HOW TO RUN THIS

1. You are given **one part** at a time (A, B, C, D, E, F).
2. Execute only that part. Nothing from later parts.
3. Run that part's verification commands.
4. Emit the **COMPACT CHECKPOINT** block (template at bottom) — short, factual, machine-readable.
5. **STOP.** Wait for the operator to send `CONTINUE PART <next>`. The operator will compact context first.
6. If anything is ambiguous or would require a schema change, STOP early and ask — do not guess.

Never chain parts. Never skip the checkpoint. Never proceed without `CONTINUE`.

---

## GLOBAL HARD CONSTRAINTS (apply to every part)

- **No Prisma schema changes, no migrations.** Classify workflows only from existing fields
  (`Workflow.workflowTriggers[].maxRuns`, `enabled`, `runsDone`, `Workflow.status`, `Workflow.createdAt`).
- **No `.env` edits.** You may edit `.env.example` for documentation only. Never print or commit secrets.
- **Do not weaken/delete existing tests.** Do not touch `middleware.ts`, auth flows, or terminal tests.
- **No new dependencies / UI libraries.** `resend` and `nodemailer` are already installed.
- **Desktop layout must not regress.** Fixes are mobile-first/backward-compatible.
- **Minimal, idiomatic diffs.** Match existing file style. No comments unless the surrounding file uses them.
- **Verification is mandatory** per part: `npx tsc --noEmit` and `npm run build` must be clean; run
  `npm test` (`tsx --test tests/*.test.ts`) when the part touches logic and report the result.
- **Stop conditions:** ambiguous requirement, schema change needed, secret handling, or a failing gate you
  cannot fix within scope → STOP and report; do not work around it.

---

## PART A — Mobile sidebar bug (root cause + fix)

**Goal:** On <768px the desktop sidebar must be fully hidden until the TopBar Menu button opens the mobile drawer.

**Root cause (verified):** `components/app-shell/app-shell.tsx` wraps the desktop `<Sidebar>` in
`<div ref={sidebarContainerRef} className="fixed inset-y-0 left-0 z-40">`. `components/app-shell/sidebar.tsx`
renders `w-60 border-r` whenever `isCollapsed === false`. On mobile `isCollapsed` is always false
(`isDesktop()` is false), so the full desktop sidebar stays visible and overlaps content.

**Steps:**
1. Add `hidden md:block` to the desktop sidebar wrapper `<div>` in `app-shell.tsx` (the fix).
2. Ensure the desktop-only reveal handle (already `md:flex`) and left hot-zone cannot render/trigger on mobile.
3. Confirm `MobileNav` (drawer, `z-50`, `md:hidden`) is the ONLY nav <768px; opened by TopBar Menu, closed by
   X / overlay / Escape; body scroll locked only while open.
4. Desktop (>=768px): hover-reveal, pin, and collapse behaviour unchanged.

**Do not:** restructure the shell, change z-index strategy, or alter TopBar.

**Verify:** `npx tsc --noEmit`; `npm run build`. Manual: 360/390/768 widths — no sidebar until Menu; closes cleanly.

**Acceptance:** sidebar has zero visible width on mobile until the drawer opens; desktop unchanged.

**STOP → COMPACT CHECKPOINT → await `CONTINUE PART B`.**

---

## PART B — Mobile responsive pass

**Goal:** No horizontal page overflow and readable layout at 360–767px on all app pages.

**Pages:** `app/dashboard/page.tsx`, `dashboard/assets`, `dashboard/assessments`, `dashboard/findings` (+`[id]`),
`dashboard/evidence` (+`[id]`), `dashboard/workflows` (+`[id]`, `new`), `dashboard/reports` (+`[id]`),
`dashboard/agent`, `dashboard/integrations`, `dashboard/admin`, `settings`, `app/shield`.

**Rules:**
- Wide tables → wrap in `overflow-x-auto` with a `min-w-[...]` table so they scroll, never overflow the page.
- Multi-column grids / flex toolbars → stack or `flex-wrap` below `md`; buttons + fields full-width on mobile.
- Long strings (titles, emails, targets) → `truncate`/`break-words`; no page-level horizontal scroll.
- Tab/filter rows → horizontally scrollable (`overflow-x-auto`).
- Consistent padding; remove fixed widths exceeding the viewport. Do NOT redesign desktop.

**Verify:** `npx tsc --noEmit`; `npm run build`. Report a per-page before/after summary (or screenshots).

**Acceptance:** every listed page fits the viewport with no horizontal scroll at 360px; desktop unchanged.

**STOP → COMPACT CHECKPOINT → await `CONTINUE PART C`.**

---

## PART C — Tab purpose + remove repeated asset lists

**Goal:** Each dashboard tab shows only its own dataset and states its purpose (they currently look like
duplicates of the asset list).

**Per page:**
- **Assets:** inventory only (target, type, group, scope, tested/untested) + purpose subtitle.
- **Assessments:** `ProgramAssessment` runs only (not the asset inventory) + purpose subtitle.
- **Findings:** `AgentFinding` evidence records only (title, access type, severity, status, target) + purpose subtitle.
- **Evidence:** provenance/raw evidence (findings-with-evidence + report docs) only + purpose subtitle.
- **Reports:** `ReportDocument` list only + purpose subtitle.
- **Workflows:** workflow definitions/runs only + purpose subtitle.

**Rules:** distinct `<h1>` + one-line purpose subtitle per tab; correct columns/data source; purpose-specific
empty state + CTA; remove any duplicated asset table from non-Assets pages. No data-model changes.

**Verify:** `npx tsc --noEmit`; `npm run build`. List each tab's data source to prove no duplication.

**Acceptance:** no two tabs render the same all-assets list; each states its purpose and shows its own data.

**STOP → COMPACT CHECKPOINT → await `CONTINUE PART D`.**

---

## PART D — Agent workflow delete + update tools (confirmed missing)

**Goal:** Expose `delete_workflow` and `update_workflow` to the MSS agent, company-scoped.

**Facts (verified):** the LLM tool list in `lib/clin/cline-session.ts` has `list_workflows`, `save_workflow`,
`mss_create_workflow_run`, `mss_create_workflow_trigger` — but **no delete and no update**. The logic exists in
`lib/assessment/agent-actions.ts` (`createWorkflow`/`updateWorkflow`/`deleteWorkflow`) but is not wired as a tool.

**Steps:**
1. Add tool `delete_workflow { workflowId }` in `lib/clin/cline-session.ts`: resolve user's company (as
   `list_workflows` does), load workflow, reject non-owner (`forbidden`) / unknown (`workflow_not_found`),
   delete (cascades triggers/steps/runs), return `{ ok, workflowId, deleted }`. Description must instruct the
   agent to confirm intent with the user first (destructive).
2. Add tool `update_workflow { workflowId, name?, description?, agentPrompt?, status?, enabled? }` that updates
   only owned workflows (mirror `agent-actions.updateWorkflow`); never allow company reassignment.
3. Document both in `lib/prompts/registry.ts` and add them to the system prompt tool list.
4. Ownership/company scoping identical to existing tools — no cross-company access.

**Verify:** `npx tsc --noEmit`; `npm run build`; `npm test` if touched logic. Show the new tool definitions.

**Acceptance:** agent deletes/updates only its own company's workflows; other companies untouched; docs updated.

**STOP → COMPACT CHECKPOINT → await `CONTINUE PART E`.**

---

## PART E — Real email send via Resend (reuse Spaceworker), sender Mainstreet / MSS Agent

**Goal:** Agent-triggered emails actually send; sender name is "Mainstreet", and "MSS Agent" when from the agent.

**Facts (verified):** `/Users/mikeolab/spaceworker/lib/email.ts` uses **Resend** with env `RESEND_API_KEY` +
`EMAIL_FROM`. MSS already depends on `resend` and `.env.example` has `RESEND_API_KEY`, but there is **no
`lib/email.ts`** and `mss_send_email` only inserts a `Notification` row (status `pending`) — it never sends.

**Steps:**
1. Create `lib/email.ts` (`server-only`) mirroring Spaceworker: `sendEmail({ to, subject, html, fromAgent? })`
   via Resend, reading `RESEND_API_KEY` + `EMAIL_FROM`. Default From `Mainstreet <address from EMAIL_FROM>`;
   when `fromAgent` true use `MSS Agent <same address>`. Throw a clear error if key missing. Never log secrets.
2. Update `mss_send_email` in `lib/clin/cline-session.ts` to actually send after creating the Notification:
   set `status:"sent"` + `sentAt` on success, `status:"failed"` + `failedAt` + `error` on failure. Add optional
   `fromAgent:boolean` and `type` (default `"workflow_approval"`) so the agent can request human approval.
   If `NotificationPreference.emailEnabled === false`, skip send and report that clearly.
3. `.env.example`: document `EMAIL_FROM` (same domain as Spaceworker); note `RESEND_API_KEY` is the same
   account/key used in Spaceworker (owner wires the real value on the VPS; never commit).

**Verify:** `npx tsc --noEmit`; `npm run build`. Provide a local dry-run/mock showing sender "Mainstreet" vs
"MSS Agent", and that Notification status transitions correctly. Do NOT send to real external addresses.

**Acceptance:** real send path wired via Resend; correct sender names; status reflects sent/failed; no secret leak.

**STOP → COMPACT CHECKPOINT → await `CONTINUE PART F`.**

---

## PART F — Workflow Active/One-time sub-tabs + 14-day auto-delete (reports remain)

**Goal:** Active tab shows recurring + active/pending only; one-time move to their own tab; one-time workflows
auto-purge after 14 days; reports are never deleted.

**Classification (existing fields only):**
- `recurring` = a trigger exists with `maxRuns === -1` OR `maxRuns > 1`
- `one_time`  = a trigger exists with `maxRuns === 1`, OR no trigger at all

**Steps:**
1. Extract a pure classifier to `lib/workflows/classify.ts` (used by page + cleanup).
2. UI (`app/dashboard/workflows/page.tsx` + `components/workflow-list.tsx`): add sub-tabs **Active** and
   **One-time** (an "All" only if trivial), with counts. Active = recurring + any workflow whose latest run is
   `pending|running|needs_human`. One-time = all `one_time` workflows. Default = Active.
3. Auto-delete in `app/internal/scheduler/tick/route.ts`, **at the start** and inside a **separate function**
   (do not alter the due-trigger loop / run-execution semantics): delete `Workflow` rows where
   `createdAt < now - 14d` AND (no trigger OR every `trigger.maxRuns === 1`) AND status in
   `('completed','archived','draft')` or another finished one-time state. Never delete recurring. Idempotent.
   Catch cleanup errors without failing the tick; include `oneTimeDeleted` in the JSON response.
4. Reports safety: `ReportDocument` is group-scoped (`groupId`), not workflow-scoped — deleting a Workflow must
   not touch reports. Assert this in the report; do not add workflow→report cascade.
5. Add `tests/workflow-classify.test.ts` covering unlimited→recurring, maxRuns=1→one-time, no trigger→one-time,
   maxRuns>1→recurring.

**Verify:** `npx tsc --noEmit`; `npm run build`; `npm test`. Show the classifier test output and the cleanup predicate.

**Acceptance:** Active = recurring + active/pending; One-time holds one-time; >14d one-time purged by scheduler;
recurring + all reports untouched; cleanup cannot crash the tick.

**STOP → COMPACT CHECKPOINT → hand back to senior for review.**

---

## COMPACT CHECKPOINT (emit verbatim after every part)

```
PART: <A|B|C|D|E|F> — <title>
STATUS: <done | blocked>
FILES CHANGED:
  - path — one-line reason
KEY DECISIONS:
  - ...
VERIFICATION:
  - npx tsc --noEmit: <pass/fail + 1 line>
  - npm run build: <pass/fail + 1 line>
  - npm test: <pass/fail + summary | n/a>
SCHEMA CHANGE: none
SECRETS TOUCHED: no
OPEN ISSUES / BLOCKERS:
  - ...
NEXT PART: <B|C|D|E|F|senior review> (do NOT start until operator sends CONTINUE)
```

Everything the next session needs must fit in this checkpoint. Keep it tight; no prose.

---

## AFTER PART F — senior review gate (hand back, do not self-approve)

The senior reviewer will: inspect the diff, re-run `tsc`/`build`/`test`, verify mobile + tabs + email + cleanup,
and confirm no schema/secret drift. Only then does the phased Bumble-assessment workflow work begin.
