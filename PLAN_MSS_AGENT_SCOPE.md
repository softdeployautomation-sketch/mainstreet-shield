# MSS Agent Platform — Scoped Improvement Plan

**Status:** Scoped plan (awaiting approval) — no implementation yet  
**Project:** MainStreet Shield (Next.js 16, Prisma, PostgreSQL, Cline SDK)  
**Source:** `lib/clin/cline-session.ts`, `lib/prompts/registry.ts`, `app/api/mss/agent/`  
**VPS:** `207.244.224.57` (`/opt/mainstreet-shield/`, SSH key `~/.ssh/tacticalrmm_vps`)  
**Parent doc:** `HOW_WE_MOVE_FAST.md`

---

## Rescope decisions vs. open-issues list

| Item | Decision | Rationale |
|------|----------|-----------|
| Metasploit + Sliver wiring | **Option B (Full)** — real msfconsole/sliver-client invocation, real-time output capture, module option validation, RHOST/RPORT defaults, result ingestion into `AgentFinding` | Stubs currently just return `"queued"` notes; full integration makes exploitation actually executable |
| Proactive attacker mindset | Agent must **do web research based on discovered assets** to figure out break-in paths, try multiple exploitation paths, not stop at first dead end | Real attacker methodology: recon → research → exploit → pivot → gain more assets |
| Java4Shell (CVE-2026-114938) | **No dedicated tool.** Integrate knowledge into agent research/system prompt + memory system | It's an OpenJDK Base64-decoder memory-corruption (server-side Java runtime bug), not a scanner binary to allow-list. Usefulness: train agent to detect Java apps + base64/deserialization/expression-language RCE surface; use the narrative to attract bug hunters |
| ffuf / katana bugs | Fix as originally planned (wordlist `-w`, `-u` flag, allow-list msf/sliver binaries) | Root causes confirmed in code (`cline-session.ts:1238`, `:1304`) |
| Workflow chat ECONNRESET | Trace `sendClineMessage`/`startClineSession` cold-resume path; fix session/handshake specific to workflow chat | Confirmed both `/app/api/mss/agent/chat/route.ts` and `.../workflow/route.ts` call the same cline-session functions |

## VPS inventory (verified)

| Tool | Path | Origin |
|------|------|--------|
| metasploit (`msfconsole`, `msfvenom`) | `/usr/bin/`, framework `/opt/metasploit-framework/` | apt `metasploit-framework 6.5.13` |
| **Sliver C2** (`sliver-client`) ← the "unknown second tool" | `/usr/local/bin/sliver-client` | Go binary |
| ffuf | `/usr/local/bin/ffuf` | Go binary (Sep 9) |
| katana | `/usr/local/bin/katana` → `/root/go/bin/katana` | Go binary (Nov 22) |
| nuclei | `/usr/local/bin/nuclei` | Go binary (Aug 8) |
| httpx | `/usr/local/bin/httpx` → `/root/go/bin/httpx` | Go binary (Nov 22) |
| nmap / sqlmap / hydra / dirb / masscan | `/usr/bin/` | apt |
| Wordlists | `/opt/seclists/` (full SecLists) + `/usr/share/wordlists/` | present |

## Workstreams & task drafts

### WS-1: Fix ffuf & katana scanner bugs (wordlist / input config)

**T-1.1 ffuf wordlist** — `mss_ffuf_scan` (`cline-session.ts:1238`) runs `ffuf -of json -o <file> -rate 1 -t 1 -u <target>/FUZZ` with **no `-w <wordlist>`**.
- Add optional `wordlist` input field to `mss_ffuf_scan` schema
- Default to `/opt/seclists/Discovery/Web-Content/common.txt` when not specified
- Append `-w <wordlist>` to the `runSafe("ffuf", ...)` args

**T-1.2 katana input flag** — `mss_katana_scan` (`:1304`) runs `katana -o <file> <target>` (positional URL).
- Change to `katana -u <target> -o <file>` (modern katana expects `-u`)

**T-1.3 Allow-list msf & sliver binaries** — Add `msfconsole`, `msfvenom`, `sliver-client` to `SCANNER_ALLOW_LIST` so `runSafe()` permits them.

### WS-2: Full Metasploit + Sliver C2 integration (Option B — Approved)

**T-2.1 `mss_metasploit_exploit`** (`:3927`) — replace stub with real invocation:
- Build `msfconsole -x "use <module>; set RHOST <target>; [set RPORT]; [set options]; run"` command via `runSafe()`
- Module option validation (require `module` + `target`; apply sane RHOST/RPORT defaults from `options`)
- Real-time output capture (not just "queued" note); parse result
- On success, ingest result into `AgentFinding` via `mss_add_finding`/`create_finding` (target, evidence, severity)
- Return `{ ok, module, target, output, findingId? }`

**T-2.2 `mss_sliver_c2`** (`:3948`) — replace stub with real invocation:
- Build `sliver-client` commands (generate implant / listener) via `runSafe()`
- Validate `implant_name`, `listener`, `target`
- Real-time output capture + result ingestion into findings
- Return `{ ok, implant_name, listener, target, output, findingId? }`

### WS-3: Fix workflow chat ECONNRESET

**T-3.1 Trace the reset** — Read `sendClineMessage` (`cline-session.ts:4278`) and `startClineSession` (`:4057`) cold-resume path. Compare `/app/api/mss/agent/chat/route.ts` (works) vs `/app/api/mss/agent/workflow/route.ts` (ECONNRESET).
- Likely: session resume after ClineCore restart drops the SSE stream, or missing session row → new-session handshake failure specific to workflow-chat context

**T-3.2 Fix** — Ensure workflow chat reuses the same resilient resume/retry logic as regular chat; surface a clear reconnect message instead of a raw `ECONNRESET`.

### WS-4: Proactive attacker mindset (approved direction)

**T-4.1 Agent researches from discovered assets** — System prompt instructs the agent to:
- After each scan finds assets/services, use `mss_research_tool` + web research to learn how those specific services/versions are broken into (not just run tools blindly)
- Chain findings: e.g. nmap finds FTP → research vsftpd version → try metasploit module → on success gain shell → use that shell/credential to pivot to more assets
- Try **multiple exploitation paths**, don't stop at first dead end; record each path in memory

**T-4.2 Autonomous workflow handoff** — When a task runs long / stalls:
- Create a follow-up workflow via `save_workflow` + `mss_create_workflow_run`
- Reference exactly where the previous agent stopped (target, module, partial output, next step)
- Hand off to another agent session with full context

**T-4.3 System prompt rewrite** — `lib/prompts/registry.ts` (`DEFAULT_MSS_POLICY` + `SAFETY_INVARIANTS`):
- Shift from reactive ("use when the user asks") to proactive attacker posture
- Explicit instruction to use metasploit/sliver proactively during deep/shell scans without waiting for user prompts
- Research-before-exploit rule retained (`mss_research_tool` first)

### WS-5: Memory system integration + Java4Shell knowledge (no dedicated tool)

**T-5.1 Connect agent to existing memory tools** — `mss_remember`, `mss_recall`, `mss_link_memory`, `mss_note_outcome`, `mss_list_hypotheses`, `mss_propose_playbook` (already exist in `mssTools`)
- System prompt instructions (per deepagents `MEMORY_SYSTEM_PROMPT` patterns): persist learning across sessions, tag salience, learn from feedback, update memories on corrections
- Agent-to-agent handooff: when creating follow-up workflows, pass context via memory nodes + workflow `agentPrompt`

**T-5.2 Java4Shell knowledge integration** — No `java4shell_exploit` tool.
- Add to system prompt/research guidance: recognize Java applications, test for base64-decoder / deserialization / template-injection / expression-language RCE surface
- Agent records Java4Shell-class hypotheses as memory nodes (`mss_remember`/`mss_link_memory`) for future sessions
- Narrative/marketing material: "MSS Agent discovers Java4Shell-style RCE" — attract bug hunters to the platform

## Deliverable order (implementation after your approval)

1. **T-1.1 → T-1.3** Scanner fixes (ffuf wordlist, katana `-u`, allow-list msf/sliver)
2. **T-2.1 → T-2.2** Full metasploit + sliver integration (Option B)
3. **T-3.1 → T-3.2** Workflow chat ECONNRESET fix
4. **T-4.1 → T-4.3** Proactive attacker mindset + workflow handoff
5. **T-5.1 → T-5.2** Memory integration + Java4Shell knowledge (no dedicated tool)

## Pre-implementation checks

- [ ] `npx tsc --noEmit` → 0 errors before each commit
- [ ] Test ffuf/katana actually complete on an in-scope target (wordlist + `-u` present)
- [ ] Test metasploit + sliver actually invoke binaries and ingest findings
- [ ] Verify workflow chat no longer returns ECONNRESET
- [ ] Clean up test data from DB after verification

---

**Next step:** Reply with approval (or edits) on this scoped plan, and I'll begin implementation starting with WS-1.
