# Bug Bounty Rescope Plan — Bumble & Badoo (HackerOne)

**Date:** 11 December 2026
**Status:** Rescoped for active vulnerability hunting within authorized scope.
**Relationship to prior doc:** Supersedes the forward-looking planning sections of `bug_bounty_learning_handover_plan (3).md` (§5, §19–24) as the operative hunt plan. Does **not** supersede: the authorization gates (§3, §24.1–24.2), the 50-asset scope snapshot (§21.2), the policy capture (§21.4), or the safety rules. Those remain binding.

---

## 1. Rescoped objective

Move from readiness/planning work to **active, staged vulnerability hunting** against the Bumble & Badoo program, with the goal of producing **report-ready findings with working PoCs**.

This rescope changes *what we hunt for and in what order*. It does not change:

- What is authorized (only assets/rules on the current HackerOne scope page).
- The prohibition on DoS, brute force, social engineering, phishing, and privacy-risking activity.
- The requirement for operator approval of the engagement before active testing (§24.2).
- Evidence-over-hypothesis discipline: a scanner hit or test result is an observation, not a finding.

**Definition of done for this plan:** at least one submitted (or submission-ready) report with reproducible PoC and demonstrated impact, plus a reusable findings log and updated playbook memory in MSS.

---

## 2. Program snapshot (condensed; full copy in original doc §21)

| Item | Value |
|---|---|
| Program | Bumble & Badoo on HackerOne (verified) |
| Eligible assets | 50 (39 domains, 5 iOS, 6 Android) — full list in original doc §21.2 |
| Ineligible | 5 (`thebeehive`, `shop`, `honey`, `brand`, `blog`.bumble.com) |
| Top rewards | Band 4: $500–$6,000; Geneva & `com.bumble.app` Band 4: $4,000–$6,000 |
| Metrics | $153,883 paid total; avg bounty $250–$300; 162 reports/90d; 81% response efficiency |
| Key exclusions | Theory-only, scanner-only, header/cookie nits, OCR CAPTCHA bypass, enumeration without sensitive data, generic rate-limit issues, rooted-device-only issues |
| Fixed bounty | Dangling domain/takeover: $100 |
| Prohibited | Social engineering, DoS/flooding, anything risking user privacy or service stability |
| High-priority | Bumble mobile iOS/Android, BFF/Geneva mobile+web, `www.bumble.com`, `bma.bumble.com` (Geneva added 14 Mar 2025, high priority, Bumble-level rewards) |

**Recheck triggers (unchanged):** before any active testing, before submission, whenever Scope/Guidelines/Updates dates change. Unknown rate limits/API permissions remain unknown — do not assume automation is permitted beyond what the page states.

---

## 3. Research summary — what has actually been found here and on similar programs

### 3.1 Bumble/Badoo disclosed reports (bugbounty.wiki: 37 disclosed, 9 paid, median $280, total $5,017)

| Class | Example | Notes |
|---|---|---|
| Location exfiltration via trilateration | #1234406, CVSS 6.5 | Rounded distance field → exact location; also KU Leuven "oracle trilateration" (fixed 2023 by 3-decimal rounding) |
| IDOR on legacy API | #126861 `badoo.com/api.phtml?SERVER_GET_USER` | Direct object access to user records — the classic payout |
| User-ID enumeration | #1005020 | Only qualifies with sensitive data exposure or scale |
| OAuth misconfiguration → pre-ATO | disclosed | Account takeover = Critical band |
| Race condition on free premium | disclosed | Business-logic race; paid |
| 4-digit OTP weaknesses | disclosed | OTP guess/brute must not cross into prohibited brute force — test design flaws (reuse, no lockout *bypass*, entropy), not volume attacks |
| Chat read-status info disclosure | disclosed | Usually Informative unless scalable |
| Rate-limit bypass (`badautoreply`) | #867855, CVSS 5.3 | Only reportable with meaningful demonstrated impact (program rule) |

### 3.2 Academic/industry findings on this exact app family

- **KU Leuven / Black Hat USA 2024** ("Swipe Left for Identity Theft"): all 15 dating apps studied leak data via API beyond what UI shows. Bumble/Badoo were vulnerable to oracle trilateration (fixed). **Durable class: API over-disclosure** — server sends exact birthday, hidden gender/orientation, like status, etc. that the UI omits.
- **Robert Heaton 2021:** Bumble swipe API returned exact location → fixed in 72 hours; program then added match-queue restrictions to blunt future arbitrary-user attacks. Lesson: **test with two accounts you own**; arbitrary-user attacks may be structurally limited.
- **Tinder program:** $188,700 paid, 130 resolved — dating-app API/authz bugs pay consistently.

### 3.3 Tech stack (drives tool and class selection)

- **Geneva/BFF backend:** TypeScript + Go, **GraphQL** (iOS/Android/web clients). Staging: `*-geneva-staging.com/.chat`, `api.`, `gateway.`, `router.`, `sockets.` (websockets), `presence.`, `social.`, `payments.`, `links.`, `deeplinks.`, `go.`, `app.`, `web.`
- **Badoo legacy:** `api.phtml`-style endpoints still historically vulnerable; regional hosts `us1/eu1/mus1/meu1/m.badoo.com`; payment hosts `ccardsus1/ccardseu1.badoo.com`; `translate.badoo.com`; CDN `badoocdn.com`.
- **Staging in scope = highest vuln density.** Staging builds (TestFlight `Y4cHu289`, Firebase App Distribution `com.genevachat.staging`) often have debug features, weaker auth, verbose errors, test accounts.

---

## 4. Target prioritization (tiered shortlist from the 50)

**Tier 1 — highest expected value (start here):**
1. `api.geneva-staging.com`, `gateway.geneva-staging.com`, `router.geneva-staging.com` — GraphQL/API surface, staging auth weaknesses
2. `www.geneva-staging.com`, `app.geneva-staging.com`, `web.geneva-staging.com` — Geneva web (high priority per program)
3. `com.genevachat.staging` (Firebase APK), TestFlight `Y4cHu289` — staging mobile builds
4. `www.bumble.com`, `bma.bumble.com` — Tier 1 production web
5. `com.bumble.app`, Bumble iOS `930441707` — flagship mobile

**Tier 2 — rich secondary surface:**
6. `sockets.*`, `presence.*`, `social.*` (geneva-staging) — websocket authz, subscription abuse, presence/location leakage
7. `payments.geneva-staging.*`, `ccardsus1/ccardseu1.badoo.com` — payment logic, coupon/amount manipulation, webhook forgery
8. `deeplinks.*`, `links.*`, `go.*` (geneva-staging) — token leakage, redirect chains, intent injection
9. `com.badoo.mobile`, Badoo iOS `351331194` — legacy API surface (`api.phtml` lineage)
10. `badoo.com`, `m.badoo.com`, `us1/eu1/mus1/meu1.badoo.com`

**Tier 3 — opportunistic:**
11. `translate.badoo.com` — injection/SSTI-class checks on translation pipeline
12. `badoocdn.com` — bucket/ACL misconfig, overwrite
13. `hotornot.com`, `chatdate.app` — legacy, likely low reward band ($10–$750)
14. `corp.badoo.com` — corporate surface, low priority, careful handling
15. Dangling DNS / subdomain takeover across all eligible domains → $100 fixed, quick wins

**Out of scope, never touch:** the 5 ineligible `*.bumble.com` properties; anything not on the current scope page.

---

## 5. Vulnerability-class playbooks (ranked by historical payout)

### Playbook A — Object-level authz (IDOR/BOLA/BFLA) — Tier A
- **Why:** Direct precedent (#126861), Critical band = ATO/multi-user impact.
- **How:** Two researcher-owned accounts. Enumerate object IDs across: profile records, photos, messages/matches, purchases/subscriptions, settings, admin/modifier functions. Test read *and* write (change victim field), test horizontal (user↔user) and vertical (user→staff).
- **Evidence:** request/response pair for both accounts showing victim data or state change, plus impact statement.
- **Tools:** manual with proxy (see §7 gap), `ffuf` for ID patterns, MSS finding records.

### Playbook B — Account takeover chains — Tier A
- **Why:** Critical band ($500–$6,000). OAuth misconfig precedent.
- **How:** registration → login → OTP → password reset → OAuth/SSO → session fixation → logout-invalidations. Look for: reset-token reuse/oracle, OTP design flaws (not volume brute force), OAuth redirect_uri/`state`/code-reuse, email-change without reauth, session not invalidated, 2FA bypass logic.
- **Stop condition:** never enumerate OTPs at volume (prohibited brute force). Test *logic*, not *rate*.

### Playbook C — Business-logic races — Tier A
- **Why:** Paid precedent (free-premium race). Band 3–4 possible.
- **How:** bounded concurrent requests on: purchase/credit application, coupon/redeem, undo/superlike/free-limit resets, trial-to-paid transitions. Use 2–10 parallel requests, not flooding (DoS prohibited). One-shot PoC is enough.
- **Tools:** manual parallel curl/turbo-intruder style (see §7), record timestamps + final state.

### Playbook D — API over-disclosure / privacy leakage — Tier A
- **Why:** KU Leuven class, endemic in this app family, scalable = High.
- **How:** Diff full API responses against UI rendering for both accounts: exact birthday vs age, hidden gender/orientation, like/match status of non-matches, location precision (filters API, distance fields, any regression of the 3-decimal rounding fix), read receipts, last-seen, blocked-user data.
- **Scalability bar:** program rejects isolated/manual inference — demonstrate batch/predictable-ID access.

### Playbook E — GraphQL attacks (Geneva/BFF) — Tier A/B
- **Why:** GraphQL is the Geneva backend; authz lives at resolver level and is frequently missed; rewards up to $6,000.
- **How (in order):**
  1. Introspection enabled? (`{__schema{queryType{name}}}`)
  2. Field-suggestion schema leakage (misspelled field → "Did you mean…?"; clairvoyance-style reconstruction if introspection off)
  3. Field-level authz: query objects as low-priv user that should require owner/staff
  4. Alias denylist bypass (`s: adminUsers`), batching to evade rate counters (careful: no flooding)
  5. Relay `node(id:)` alternate resolver vs type-specific query comparison
  6. Mutation authz (updateProfile/delete on victim IDs)
  7. Underlying REST exposure behind the GraphQL layer
- **Do not:** deep-nesting/complexity DoS queries (prohibited).

### Playbook F — Websocket/presence (`sockets.`, `presence.`, `social.`) — Tier B
- **How:** subscription authz (subscribe to victim channel/presence without auth), message injection/spoofing, IDOR on room IDs, presence/location leakage, token in query-string logging. Capture frames as evidence.

### Playbook G — Payment & coupon logic — Tier B
- **How:** amount/currency manipulation, negative quantities, coupon stacking, race on redeem, webhook signature bypass (`payments.geneva-staging`, `ccards*.badoo.com`), trial abuse. Never complete a real charge beyond minimal PoC; prefer staging.

### Playbook H — Redirects/deeplinks/SSRF — Tier B
- **How:** `links.*`/`go.*`/`deeplinks.*` open-redirect chains → token/code leakage; Android intent/universal-link hijack; link-preview/unfurl SSRF (fetch internal endpoints, metadata services) — SSRF is the realistic path toward any RCE-class impact; file-upload → path traversal/webshell on avatar/attachment endpoints.

### Playbook I — Source/config exposure — Tier B (fast)
- **How:** `.git`, sourcemaps (`.js.map`), staging `.env`/config, verbose error stacktraces, Swagger/OpenAPI, Firebase/GCS bucket listing, CORS `*` + credentials on auth endpoints, debug endpoints (`/debug`, `/actuator`, `/graphql/playground`).

### Playbook J — XSS/HTML injection in social content — Tier C
- **How:** bio, display name, messages, chat markdown, photo captions — stored XSS with cookie/session impact. Program rates page-output-only XSS as Low; need real impact (session/action).

### Playbook K — RCE/shell-class (operator-requested, realistic paths only) — Tier C
- **Why:** operator explicitly wants any-class hunting including possible shell access.
- **Realistic in-scope vectors, in order of likelihood:** SSRF → cloud metadata/internal admin → credential capture; upload → webshell; SSTI on `translate.badoo.com` or templating; deserialization in legacy Badoo endpoints; staging debug consoles (often enabled in staging); CI/CD or bucket write access → deploy-pipeline abuse.
- **Hard limits:** no destructive actions, no persistence beyond PoC, no touching infra outside scope, no DoS. If shell is obtained: demonstrate with minimal read-only proof (e.g. `id`/hostname), document immediately, **stop**, hand to operator — do not explore further without approval.

---

## 6. Evidence & findings contract (per finding)

Every finding recorded in MSS (`mss_create_finding` / `create_finding`) must contain:

1. **Asset** — exact in-scope asset from the 50-list (or live scope page).
2. **Class + playbook** — A–K mapping.
3. **Severity rationale** — mapped to program examples (Low/Medium/High/Critical in §21.4); never inferred from asset ceiling.
4. **Reproduction steps** — numbered, deterministic, from clean state.
5. **Raw evidence** — full request/response, timestamps, both-account comparison, screenshots/video where UI-relevant. Stored as observation, labeled `hypothesis` until reviewed.
6. **Impact statement** — what a real attacker gains, at what scale.
7. **Scope confirmation** — asset was eligible on date checked.
8. **PII handling** — minimize, use only for investigation, delete after testing, confirm deletion in report.

**Status lifecycle:** `observation` → `hypothesis` → `validated (PoC)` → `operator-reviewed` → `submitted` → `triaged/resolved`. Scanner output enters at `observation` only.

---

## 7. Tooling — available vs missing

### Available (MSS inventory, original doc §8)
Recon/scan: `mss_nmap_scan`, `mss_nuclei_scan`, `mss_ffuf_scan`, `mss_httpx_scan`, `mss_katana_scan`, `mss_dalfox_scan`, `mss_sqlmap_scan`, `mss_bbot_scan`, `mss_masscan_scan`, `mss_ingest_*`.
Planning/state: `mss_plan_scan`, `mss_execute_scan_step`, `mss_set_goals/constraints`, `mss_record_coverage`, `mss_steer_scan`, `mss_get_scan_results`.
Findings/memory/reporting: `mss_create_finding`, `mss_update_finding`, `mss_record_fact`, `mss_remember/recall`, `mss_create_report_document`, etc.
Exploitation: `mss_metasploit_exploit`, `mss_sliver_c2`, `mss_hydra_scan`, `mss_wordlist`.

**Fit notes:** ffuf/katana/httpx/nuclei/bbot = core for Stages 1–2 and Playbook I. dalfox/sqlmap = conditional (only after manual confirmation path exists; scanner-only reports don't qualify). **hydra = effectively unusable** (brute force prohibited). **metasploit/sliver = out of place for this program** (no C2 need; exploitation must be app-layer PoC, not infra compromise). Rate and concurrency must stay conservative — program automation limits are an explicit unknown (§21.8).

### Missing tools — gaps to acquire later (not blockers for Stages 1–4)
| Gap | Why needed | Suggested tool |
|---|---|---|
| Intercepting proxy | Essential for mobile/API traffic diffing, replay, race PoCs | Burp Suite (Pro for turbo-intruder), Caido, or mitmproxy |
| Mobile reverse engineering | Staging APK/IPA analysis, hidden endpoints, cert pinning bypass | jadx, apktool, objection, frida, Ghidra/r2, class-dump |
| GraphQL suite | Playbook E efficiency | inql, batchql, clairvoyance |
| Endpoint/secret discovery | Playbook I/H | gau, waybackurls, linkfinder, trufflehog/gitleaks |
| Race harness | Playbook C | turbo-intruder scripts, racr-style tool |
| JWT/session toolkit | Playbook B | jwt_tool |
| Visual recon | fast surface mapping | gowitness/aquatone |
| WebSocket client w/ auth replay | Playbook F | wscat + proxy, or Burp WS |

**Acquisition order when approved:** proxy → mobile RE → GraphQL suite → race harness → rest. Record each acquisition in the tool inventory; do not run new tools against targets before they are registered in MSS with scope constraints.

---

## 8. Stage-gate protocol (summary; full prompt in `BUG_BOUNTY_MSS_AGENT_STAGED_PROMPT.md`)

```
Stage 0  Pre-flight  → scope recheck, engagement record, operator approval   [HUMAN GATE]
Stage 1  Passive recon → fingerprint, map, no aggressive fuzzing
Stage 2  Auth & session → own accounts only, logic testing
Stage 3  IDOR/BOLA/BFLA → two-account matrix
Stage 4  API disclosure & privacy → response-vs-UI diff
Stage 5  GraphQL & websockets → Playbooks E/F
Stage 6  Business logic & races → Playbooks C/G (bounded concurrency)
Stage 7  Escalation → Playbooks H/I/K (SSRF, exposure, RCE-class paths)
Stage 8  Consolidate → evidence pack, report draft, operator review        [HUMAN GATE]
```

**Advance rule:** a stage completes when (a) its checklist is covered or a documented blocker is hit, (b) all observations are recorded in MSS with evidence, (c) this plan's findings log is updated, (d) the agent returns a stage report and waits for operator go/no-go. Stages 0 and 8 are hard human gates; Stages 1–7 may chain automatically only if Stage 0 approval explicitly authorized the full sequence.

**Stop conditions (any stage):** scope page changes; unknown permission becomes relevant; rate-limit/automation questions arise; PII beyond necessity is encountered; any DoS-adjacent behavior appears; shell/RCE is obtained (halt, report, await operator); operator says stop.

---

## 9. Findings log (living section — append as stages run)

| # | Date | Stage | Asset | Class | Status | Evidence ref | Notes |
|---|---|---|---|---|---|---|---|
| — | — | — | — | — | No findings yet | — | Rescope issued 11 Dec 2026; Stage 0 not started |

**Current finding status:** No confirmed Bumble/Badoo vulnerability. Prior synthetic BOLA results are not live-program evidence.

---

## 10. Open items before Stage 1

1. Operator completes Stage 0: current HackerOne Scope/Guidelines/Updates recheck, account/Signal eligibility, engagement record (8 items per original doc §24.1), explicit approval of target assets + activity.
2. Resolve (or explicitly defer) unknowns in original doc §21.8 — especially automation/rate-limit posture, which determines how Stages 1/3/6 are paced.
3. Register chosen Tier 1 assets in MSS as an approved asset group bound to the engagement approval fingerprint.
4. Decide proxy acquisition (§7) — recommended before Stage 3, acceptable to defer to between Stages 4–5.
