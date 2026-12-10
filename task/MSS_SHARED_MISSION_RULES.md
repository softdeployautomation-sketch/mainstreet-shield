# MSS Shared Mission Rules — Frontend + Backend

**Read this before any edit. Both engineers share one repo and one working tree.**
**Playbook is mandatory:** `/Users/mikeolab/spaceworker/HOW_WE_MOVE_FAST.md` (read it in full first).

## 1. Required reading order

1. `/Users/mikeolab/spaceworker/HOW_WE_MOVE_FAST.md` — full playbook. Required. Do not skip.
2. `task/MSS_SHARED_MISSION_RULES.md` — this file.
3. `task/MSS_TERMINAL_API_CONTRACT.md` — frozen terminal contract (v1).
4. Your role mission file:
   - Frontend: `task/MSS_FRONTEND_MISSION_PHASES.md`
   - Backend: `task/MSS_BACKEND_MISSION_PHASES.md`
5. `task/STEPS-MSS-UI-UX-REDESIGN.md` — constraints + protected files.
6. `task/PARALLEL_INTEGRATION_CONTRACT.md` — existing API contract.

## 2. Current baseline (do not regress)

- `npx tsc --noEmit` = 0 errors.
- `npm run build` = succeeds.
- `npm test` = 46 tests; 30 pass, 16 pre-existing DB-access failures. Record exact counts; do not modify tests to hide failures.
- `npm run lint` = pre-existing failure (no ESLint 9 flat config); do not claim lint passed.
- Working tree is intentionally dirty with uncommitted UI/backend work from the current session. Do not revert, stash, clean, or commit it.
- Terminal is **UI shell only** today. No PTY/tmux backend exists. Never fabricate terminal output.
- The responsive shell was just fixed: `h-dvh` + `min-h-0` on the scroll area. Verify it; do not undo it.

## 3. Non-negotiable rules

1. **No deploy, no production restart, no commit, no push, no branch/merge/tag, no destructive git operations.** Only the operator authorizes those.
2. **No Prisma schema or migration changes without explicit operator approval.** None are pre-approved.
3. **Never touch Phase 5G protected files:**
   - `app/api/mss/assessment/plans/[id]/approve-request/route.ts`
   - `app/api/mss/workflows/[id]/route.ts`
   - `lib/assessment/approval.ts`, `lib/assessment/orchestrator.ts`, `lib/assessment/planner.ts`, `lib/assessment/program.ts`
   - `framework/`, `lib/assessment/synthetic/`, `scripts/phase5g2b_*.sql`
   - `tests/phase5g4-end-to-end-rehearsal.test.ts`, Phase 5G reports.
4. **No invented data.** No fake findings, severities, statuses, metrics, activity, terminal output, or "connected" states. Honest unavailable states only.
5. **No secrets** in code, logs, screenshots, reports, or terminal streams.
6. **Do not break** auth, assessment, referral, workflow, report, tier, or company-scope logic.
7. **Dark + light themes** must work. Keyboard + screen-reader support required. Respect `prefers-reduced-motion`.
8. **Playbook rules apply:** task docs live under `task/`; never `source` an env file; never use `git` on the VPS as proof; verify deployed files by contents/curl; `systemctl is-active` alone is not proof.

## 4. File ownership (hard boundary)

| Area | Owner |
|---|---|
| `app/**/page.tsx` UI, `app/client-home-page.tsx`, `components/**`, `app/globals.css`, `app/layout.tsx` | Frontend |
| `app/api/**`, `lib/**`, `prisma/**`, `tests/**`, `task/MSS_TERMINAL_API_CONTRACT.md` | Backend |
| `package.json` / `package-lock.json` | Frontend, for UI deps only (announce before install). Backend deps need operator approval. |
| `task/MSS_FRONTEND_MISSION_PHASES.md` | Frontend |
| `task/MSS_BACKEND_MISSION_PHASES.md` | Backend |
| `task/MSS_SHARED_MISSION_RULES.md`, `task/MSS_COORDINATION_REQUESTS.md` | Append-only / operator-owned |

**Never edit the other role's files.** If you need a change there:
1. Append a request to `task/MSS_COORDINATION_REQUESTS.md` (append-only; never rewrite it).
2. Stop at the current compaction gate.
3. Wait for the operator/other engineer. Do not work around it.

Frontend may **read** backend files and the contract. Backend may **read** frontend files. Read only.

## 5. Dependency coordination

- Frontend may install `motion`, `@xterm/xterm`, `@xterm/addon-fit` after announcing in its checkpoint.
- Backend must not add runtime dependencies without operator approval. Prefer tmux + `child_process` over native PTY packages.
- Never run `npm install` concurrently with the other engineer. If a dependency change is needed, announce and wait for a clean window.

## 6. Phase protocol (mandatory)

Every phase ends with a **COMPACTION STOP**:

1. Run that phase's gates.
2. Append a checkpoint to your mission file (do not rewrite history):
   - Phase number/name
   - Files changed
   - Commands + exact results
   - Decisions and any contract deviation
   - Blockers/risks
   - Exact next step
3. Emit a short operator report (max 25 lines) ending with:
   `PHASE <N> COMPLETE — STOPPED FOR COMPACTION. Reply "continue <role> phase <N+1>" to proceed.`
4. **Do not edit any file or start the next phase** until the operator sends that exact continue instruction. This pause is the compaction point.
5. If the phase is blocked, say so in the same format and do not proceed.

## 7. Verification gates (run at every stop)

```bash
cd /Users/mikeolab/mainstreet-shield
npx tsc --noEmit
npm run build
# Backend additionally, when tests are reachable:
npm test
git status --short   # confirm you did not touch protected/other-role files
```

Never claim a gate passed without pasting its result. If a pre-existing failure blocks you, record it as pre-existing with exact output; do not hide it.

## 8. Role boundaries for the terminal feature

- Contract is frozen in `task/MSS_TERMINAL_API_CONTRACT.md` v1.
- Backend implements the contract. Frontend consumes it.
- Frontend must work against the contract without inventing responses. Until the API is live, show honest disconnected/error states.
- Any contract change requires: backend updates the contract doc, bumps the version, posts a coordination request, and both stop for operator approval.
