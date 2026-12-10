# MainStreet Shield — Information Architecture

Source of truth for the UI/UX redesign (Stops 1–14). Generated during Stop 1 audit.

---

## 1. Design principles

- Dark-first editorial B2B security SaaS, one accent (violet `#6a45e8`), high craft.
- Semantic tokens only (`--bg`, `--fg`, `--border`, `--brand-*`, `--surface-hover`, etc.). No hardcoded zinc/emerald/rose/white/#111.
- Both light and dark themes must work; `localStorage["ms-theme"]`, dark default, `prefers-color-scheme` respected.
- `prefers-reduced-motion` removes nonessential animation.
- Keyboard-first, screen-reader accessible (aria-current, aria-disabled, focus-visible outlines).
- Additive API changes only. Preserve existing API contracts, auth/assessment logic, database records.
- Phase 5G files are protected and must not be modified.


## 2. Route map (11 required sections + Settings)

| # | Section | Path | Tier/role gate | Notes |
|---|---------|------|----------------|-------|
| 1 | Overview | `/dashboard` | Authenticated | Existing page; summary cards + assets/workflows/lab preview |
| 2 | Assets | `/dashboard/assets` | Authenticated | Existing page; company-scoped via `CompanyAssetGroup` |
|   | Asset detail | `/dashboard/assets/[id]` | Authenticated | Needs creation |
| 3 | Assessments | `/dashboard/assessments` | Authenticated | Needs creation; joins `Program`/`ProgramAssessment` |
|   | Assessment detail | `/dashboard/assessments/[id]` | Authenticated | Needs creation |
| 4 | Findings | `/dashboard/findings` | Authenticated | Needs creation; `AgentFinding` has no `severity` field → "unclassified" state |
|   | Finding detail | `/dashboard/findings/[id]` | Authenticated | Needs creation |
| 5 | AI Agent (chat) | `/dashboard/agent` | Tier 3+ | New primary chat route; extracted from `/shield` |
| 6 | Workflows | `/dashboard/workflows` | Authenticated | Existing list page |
|   | New workflow | `/dashboard/workflows/new` | Tier 5 / admin | Existing |
|   | Workflow detail | `/dashboard/workflows/[id]` | Authenticated | Existing |
| 7 | Evidence | `/dashboard/evidence` | Authenticated | Read-only provenance; backed by `AgentFinding.evidence` + `ReportDocument` |
|   | Evidence detail | `/dashboard/evidence/[id]` | Authenticated | Needs creation |
| 8 | Reports | `/dashboard/reports` | Authenticated | Existing list page |
|   | Report detail | `/dashboard/reports/[id]` | Authenticated | Existing |
| 9 | Lab Console | `/shield` | Tier 5 | Existing VM/noVNC console; chat removed from here |
| 10 | Integrations | `/dashboard/integrations` | Authenticated | Real Cline only; others disabled honestly (no fake integrations) |
| 11 | Administration | `/dashboard/admin` | Role-gated | Index to existing admin/referral/infra capabilities |
| — | Settings | `/settings` | Authenticated | Keep reachable |

**Extraction:** Chat moves from `/shield` → `/dashboard/agent` (Tier 3+). `/shield` remains Tier 5 Lab Console / VM control only.


## 3. Real data models (available, no fabrication)

- `User`, `Company`, `CompanyAsset`, `CompanyAssetGroup`
- `ReportDocument` (belongs to `CompanyAssetGroup`; **no `companyId`** — join through group for company scope)
- `Workflow`, `WorkflowStep`, `WorkflowTrigger`, `WorkflowRun`, `WorkflowRunStep`
- `AgentFinding` — fields: `title`, `accessType` (ssh/http/database/command/other), `target`, `credentials`, `evidence` (JSON), `status` (open/reviewed/closed/active), `humanNote`, `assetId`, `workflowId`, `stepId`. **No `severity` field** → render "unclassified".
- `Program`, `ProgramAssessment`
- `ApprovalToken`, `ClineAuthSession`, `MssAgentSession`, `ClineAgentMessage`, `UserSettings`
- `AgentScanLink`, `AgentScanEvent`, `InfraActionLog`, `Notification`, `Referral`

**No models:** Evidence (standalone), Integration, Webhook, AuditLog. Evidence surfaces through `AgentFinding.evidence` and `ReportDocument`. Integrations are Cline auth only.


## 4. Backend capability map (chat)

Source: `@cline/sdk` 0.2.0 → `@cline/core` 0.2.0 (`node_modules/@cline/core/dist/ClineCore.d.ts`).

**Available on `ClineCore`:**
- `start`, `stop`, `send`, `delete`, `list`, `get`, `readMessages`, `subscribe`
- `getAccumulatedUsage(sessionId)`
- `updateSessionCompactionState(sessionId, state)`, `readSessionCompactionState(sessionId)`
- Usage helpers: `getCurrentContextSize(messages)`, `summarizeUsageFromMessages(messages)`, `accumulateUsageTotals(...)`, `createInitialAccumulatedUsage(...)`
- `CoreCompactionMode = "auto" | "manual" | "overflow_recovery"`

**NOT available:** No public `compact()` method. Compaction can only be triggered via compaction-state sidecar read/write (auto/manual/overflow_recovery). A manual "Compact" button that fakes token counts is prohibited. If a real supported trigger is found later, enable it; otherwise render "Compact — not supported by SDK (auto only)".


## 5. Known defects audited (Stops 9–12)

### A. Cline session / account switching
- `lib/clin/cline-session.ts`: `getCline()` process-wide singleton; `resetCline()` exists but is **not** called after successful device-auth connect/poll; only called on logout routes.
- `lib/clin/token-store.ts`: `clearClineAuthSession()` clears DB rows only.
- `lib/clin/cline-session.ts`: `sendClineMessage()` calls `core.send()` without validating session ownership or provider-identity fingerprint.
- `app/api/mss/agent/chat/route.ts`: `trackSession()` upserts client-supplied `sessionId` with **no ownership check** → cross-user session attachment.
- Fix: credential identity/fingerprint check before send; on mismatch abort stale session + cold-resume; reset singleton after connect/poll and logout; regression tests.

### B. Chat scrolling
- `components/agent-chat.tsx`: `max-h-[60vh] overflow-y-auto` on messages without `min-h-0` flex layout; `scrollBottom()` on every streamed delta; page-level `overflow-y-auto` on `<main>`.
- Fix: dedicated full-height chat shell (non-scrolling page wrapper, inner `flex-1 min-h-0 overflow-y-auto overscroll-contain` message scroller, composer outside, bottom sentinel, follow-only-at-bottom, preserve position when scrolled up, Jump to latest).

### C. Attachments
- Top attach works via `fileInputRef`. Bottom Composer paperclip uses dead `document.getElementById("chat-file-input")` path; `onPaste` calls `onAttach()` without the file; `send()` returns early on `!text` (file-only sends impossible).
- Fix: unified attachment pipeline; file-only sends allowed; MIME/size/count/total validation client + server; keep files on failure, clear only after success; errors + retry; remove dead hidden-input path.

### D. Context / compaction
- No public `compact()` → render disabled with precise limitation; no faked token counts.

### E. Theme coverage
- Theme init OK in `app/layout.tsx` (`ms-theme`, dark default).
- Hardcoded colors found in: `app/page.tsx` (bg-[#1a1a1a], bg-[#111], text-emerald-400), `app/dashboard/page.tsx` (zinc-*, emerald-*, text-white), `app/dashboard/assets/page.tsx` (zinc/emerald/rose), `app/dashboard/workflows/page.tsx` (emerald), `app/dashboard/workflows/[id]/page.tsx` (emerald/rose), `app/dashboard/workflows/new/components/workflow-form.tsx` (emerald/rose), `app/dashboard/reports/page.tsx` (emerald), `app/dashboard/reports/[id]/page.tsx` (emerald).
- Fix: replace with semantic tokens (`bg-bg`, `text-fg`, `border-border`, `text-brand-*`, etc.).

### F. Navigation/IA gaps
- Current nav: Overview, Assets, Workflows, Findings (disabled), Reports, Lab Console (Tier 5), Settings.
- Missing: assessments, findings (enabled), evidence, integrations, administration, agent (`/dashboard/agent`), workflow new (exists).
- Fix: extend `NAV_ITEMS` + sidebar + top-bar + dashboard tabs.


## 6. Color token migration map

| Hardcoded | Semantic replacement |
|-----------|---------------------|
| `bg-[#111]`, `bg-[#1a1a1a]` | `bg-bg` / `bg-bg-elevated` |
| `text-emerald-400`, `bg-emerald-*` | `text-brand-400` / `bg-brand-*` |
| `text-rose-*`, `bg-rose-*` | `text-fg-muted` / `bg-bg-elevated` (status use severity tokens) |
| `bg-zinc-*`, `text-zinc-*`, `border-zinc-*` | `bg-bg-subtle` / `text-fg-muted` / `border-border` |
| `text-white` on brand buttons | keep `text-white` on `bg-brand-600` (acceptable, single accent) |


## 7. Phase 5G protected files (hands-off)

- `app/api/mss/assessment/plans/[id]/approve-request/route.ts`
- `app/api/mss/workflows/[id]/route.ts`
- `lib/assessment/approval.ts`
- `lib/assessment/orchestrator.ts`
- `lib/assessment/planner.ts`
- `lib/assessment/program.ts`
- Untracked: Phase 5G reports, `framework/`, `lib/assessment/synthetic/`, `scripts/phase5g2b_*.sql`, new tests (`tests/phase5g4-end-to-end-rehearsal.test.ts`)

## 8. Stop progression

Stop 0 → Stop 1 (audit + IA, this doc) → Stop 2 (design system/theme) → Stop 3 (app shell + auto-hide sidebar + navigation) → Stop 4 (landing page) → Stop 5 (Overview + Assets + Assessments) → Stop 6 (Findings + Evidence) → Stop 7 (Workflows + Reports) → Stop 8 (AI Agent + Integrations + Administration + Lab Console) → Stop 9 (Chat trust boundary) → Stop 10 (Chat layout/scrolling/session UX) → Stop 11 (Attachments) → Stop 12 (Context usage/compaction) → Stop 13 (Chat visual redesign + QA) → Stop 14 (Final verification/screenshots/reports).

Each stop requires explicit operator authorization before proceeding.
