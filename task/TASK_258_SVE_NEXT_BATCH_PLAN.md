# TASK_258 — Next Batch Plan: Agent Tooling & Workflow Fixes

**Owner:** SVE · **Repo:** `/Users/mikeolab/mainstreet-shield` · **Branch:** `main`  
**Scope:** Fix duplicate `save_workflow`, add Metasploit + Sliver C2 + SecLists wordlist tools, upgrade system prompt, fix chat rendering  
**Rules:** Follow `/Users/mikeolab/spaceworker/HOW_WE_MOVE_FAST.md` §2/§2a/§3/§4; surgical edits; `tsc` after every file; no push/deploy/db push; commit per fix.

---

## Root Causes (verified from code + live test)

| # | Bug | Root Cause |
|---|-----|-----------|
| 1 | Agent can't create workflow | Duplicate `save_workflow` in `lib/clin/cline-session.ts`: old def at ~2917 only accepts `{name, steps}`; new def at ~3704 has execute body that only saves `name` + `status: "draft"` — ignores `agentPrompt`, `triggerType`, `oneTimeDateTime`, `cron`, `enabled`, `description` |
| 2 | Agent asks about shell access | System prompt doesn't tell agent that `save_workflow`/`mss_create_workflow_run` are safe company-owned ops; SAFETY_INVARIANTS lacks explicit guidance |
| 3 | Chat shows raw JSON scatter | `renderMessageContent` in `app/agent/page.tsx` dumps full `JSON.stringify(content)` including `tools`, `thinking`, `scanEvents` |
| 4 | No exploitation capability | Agent stops when Metasploit/Cobalt Strike/wordlists unavailable; no research-before-attack guidance |
| 5 | ffuf wordlist missing | "ffuf: Requires wordlist (not available in current tool config)" — SecLists not integrated |
| 6 | Auth flow guidance missing | Agent doesn't know to create account → capture session → reuse session for auth-protected targets |

---

## Plan: 5 Fixes, One Commit Each

### Fix 1 — Remove duplicate `save_workflow`, fully implement new one
**Status:** ✅ COMPLETE
**File:** `lib/clin/cline-session.ts`
- Deleted old duplicate `save_workflow` (~line 2916-2990)
- Rewrote new `save_workflow` execute body to save `description`, `agentPrompt`, create `WorkflowStep` entries, create `WorkflowTrigger` (daily/one_time/custom/manual)
- tsc: 0 errors
**Commit:** `fix(agent): save_workflow full impl, remove duplicate` — NOT YET COMMITTED

---

### Fix 2 — Add Metasploit + Sliver C2 + SecLists wordlist tools
**File:** `lib/clin/cline-session.ts`
- Add `mss_metasploit_exploit` tool — run Metasploit modules for initial exploitation
- Add `mss_sliver_c2` tool — deploy Sliver implant for post-exploitation
- Add `mss_wordlist` tool — manage SecLists wordlists for ffuf/hydra/directory fuzzing
- Add `mss_research_tool` tool — web research on tool usage before running
- Every tool: company-scoped, `company_not_found` when absent, ownership checks
- Run `npx tsc --noEmit` → must be 0

**Commit:** `feat(agent): add metasploit, sliver c2, wordlist, research tools`

---

### Fix 3 — Upgrade system prompt (SAFETY_INVARIANTS + DEFAULT_MSS_POLICY + MSS_TOOL_DOCS)
**File:** `lib/prompts/registry.ts`
- `SAFETY_INVARIANTS`: Add explicit guidance that `save_workflow`, `mss_create_workflow_run`, `mss_metasploit_exploit`, `mss_sliver_c2` are safe company-owned ops — use proactively, no shell-access questions
- `DEFAULT_MSS_POLICY`: Add research-before-attack guidance; auth flow (create account → capture session → reuse); one-time message awareness (agent has enough info to decide, trigger human confirmation if needed)
- `MSS_TOOL_DOCS`: Add documentation for all new tools
- Run `npx tsc --noEmit` → must be 0

**Commit:** `fix(agent): system prompt research, auth flow, one-time awareness`

---

### Fix 4 — Fix chat rendering (no raw JSON scatter)
**File:** `app/agent/page.tsx`
- Improve `renderMessageContent` to extract clean `text` from tool results
- Format tool calls as readable summaries (`→ Called toolName({args})`)
- Filter internal fields (`tools`, `thinking`, `scanEvents`)
- Run `npx tsc --noEmit` → must be 0

**Commit:** `fix(agent): chat rendering, clean tool result display`

---

### Fix 5 — Gates, scans, and verification
- `npx tsc --noEmit` → 0 errors
- `CI=true npm run build` → success
- `npx prisma validate` → OK
- Secret scan, console.log scan, transition-all scan, DSIH scan
- Report to owner for GO

**Commit:** None (verification only)

---

## Stop Condition

After all 4 implementation commits are pushed to `origin/main` and gates pass, wait for owner GO before any push, db push, or deploy.
