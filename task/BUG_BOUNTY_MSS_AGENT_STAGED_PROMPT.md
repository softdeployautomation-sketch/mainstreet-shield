# MSS Agent Staged Live-Test Prompt — Bumble & Badoo Engagement

**Date:** 11 December 2026
**Companion doc:** `BUG_BOUNTY_RESCOPE_PLAN.md` (playbooks A–K, tooling, evidence contract)
**Binding constraints:** original handover doc §3 (authorization boundary), §21.2 (50 eligible assets), §21.4 (policy/exclusions), §24.1–24.2 (engagement record + execution gate).

---

## How to use this prompt

Give the agent **one stage at a time**. Paste the stage block plus the standing rules. The agent must end every stage with a **Stage Report** and stop for your go/no-go. Do not paste future stages until the current Stage Report is accepted.

---

## STANDING RULES (repeat to the agent every stage)

1. **Scope:** Only assets marked Eligible on the current HackerOne Bumble & Badoo scope page, verified by you (the operator) at Stage 0 and re-verified whenever the page's last-updated date changes. The 50-asset snapshot in the handover doc §21.2 is a reference, not a live feed. Ineligible: `thebeehive/shop/honey/brand/blog.bumble.com`. Never touch anything else.
2. **Prohibited:** DoS/flooding, brute force (incl. OTP volume guessing), social engineering/phishing, any activity risking user privacy or service stability, rooted/jailbroken-only exploits, scanner-only reports.
3. **Accounts:** Only researcher-owned test accounts you create. Never interact with real users' data beyond the minimum needed to prove a finding; delete PII after testing and confirm deletion.
4. **Evidence over hypothesis:** every observation gets request/response, timestamp, asset, and status `observation`. Only promote to `hypothesis` → `validated` with a working PoC. Scanner hits are observations.
5. **Pacing:** automation/rate limits are an explicit unknown — conservative request rates, small concurrency (≤10 only for race PoCs), no sustained scanning. If anything looks like rate limiting, stop and report rather than work around it.
6. **Record everything:** every observation/finding goes to MSS (`mss_create_finding` or `mss_record_fact`) with evidence. Update `BUG_BOUNTY_RESCOPE_PLAN.md` §9 findings log at the end of each stage.
7. **Stop immediately and await operator** if: scope page changed, an unknown permission becomes necessary, PII beyond necessity appears, anything DoS-adjacent occurs, or **any code/shell execution on a target is achieved** (Playbook K — document minimal read-only proof, halt, do not explore).
8. **No report submission** without explicit operator review at Stage 8.

---

## STAGE 0 — Pre-flight & engagement authorization  `[HUMAN GATE — operator executes]`

**Agent tasks (read-only):**
1. List the exact target assets proposed for this engagement (from Tier 1 of the rescope plan §4).
2. Compare them against handover doc §21.2 and flag any mismatch.
3. Produce the engagement record skeleton with the 8 required fields (original doc §24.1): program+asset, policy date checked, permitted activity, authenticated-testing status, researcher eligibility/Signal, testing window, approval binding, emergency stop process. Mark every unknown as `UNKNOWN` — do not guess.
4. Produce a bounded assessment plan covering Stages 1–7 with per-stage rationale, expected evidence, and approval requirements.
5. **Do not send a single external request.**

**Operator does:** recheck HackerOne Scope/Guidelines/Updates live; confirm account eligibility; fill unknowns or explicitly accept them as deferred; approve the plan; record approval against the MSS plan fingerprint (Phase 4C enforcement).

**Gate:** No Stage 1 until operator returns: `APPROVED — assets: [...] — activity: [...] — date: ...`.

---

## STAGE 1 — Passive reconnaissance

**Goal:** fingerprint and map the attack surface of approved assets. No exploitation, no fuzzing of unknown paths, no auth testing.

**Checklist:**
- [ ] `mss_httpx_scan` / `mss_bbot_scan` over approved domains: status, tech, titles, certs, CDN/WAF.
- [ ] `mss_katana_scan` (conservative rate) crawl of Tier 1 web assets: route inventory, JS files, API paths, GraphQL endpoints, websocket URLs.
- [ ] Extract and dedupe JS endpoints/secrets candidates (look for sourcemaps `.js.map`, `.git`, config leaks — Playbook I quick wins).
- [ ] Identify GraphQL endpoints (`/graphql`, `/api/graphql`, playground) and websocket endpoints (`wss://sockets.*`) — defer probing to Stages 5.
- [ ] Fingerprint staging hosts (`*.geneva-staging.*`) vs production; note verbose errors, debug paths, default pages.
- [ ] DNS/subdomain pass for dangling-domain candidates (report-only, $100 class — do NOT take over).
- [ ] Register all discovered in-scope hosts back to MSS asset inventory; flag any discovered host NOT in the 50-list as `out-of-scope — do not test` (report to operator for scope-page check).

**Record:** asset inventory + tech map + endpoint list in MSS; quick-win exposures as `observation` findings.
**Stage Report:** coverage table (asset × checked/not), top 10 surface leads for Stage 2–7, any out-of-scope discoveries, request-volume summary.
**Stop/go:** operator approves progression.

---

## STAGE 2 — Authentication & session (Playbook B)

**Goal:** find logic flaws in the full auth lifecycle using your own accounts.

**Checklist:**
- [ ] Register test accounts (2 minimum; note staging TestFlight/Firebase builds if accessible — informational report to program if distribution full, per scope instructions).
- [ ] Login flows: password, OTP (design only — reuse, expiry, no-binding-to-session, predictable tokens; **never volume-guess**), remember-me.
- [ ] Password reset: token entropy, expiry, single-use enforcement, host-header/link poisoning, reuse after change.
- [ ] Email/phone change: reauthentication required? notification to old address? race on change?
- [ ] OAuth/SSO (if present): `redirect_uri` validation, `state`/`nonce`, code reuse, account-linking pre-ATO.
- [ ] Session: fixation, logout invalidation, concurrent session policy, JWT alg/secret/kid handling if JWT.
- [ ] 2FA: enrollment, bypass logic (not brute force), recovery codes.
- [ ] Rate-limit *bypass* (not existence) on login/reset — only report with meaningful demonstrated impact per program rule.

**Record:** each flow test as structured observation with request/response; any state change on wrong condition = `hypothesis`.
**Stage Report:** flow-by-flow result table, candidate ATO chains with severity rationale, PII deleted confirmation.
**Stop/go:** operator reviews.

---

## STAGE 3 — Object-level authorization: IDOR/BOLA/BFLA (Playbook A)

**Goal:** the highest-precedence class on this program (#126861).

**Checklist:**
- [ ] Two accounts (Victim V, Attacker A). Capture full API traffic for both during normal app/web use (Stage 1 endpoint list + manual browsing).
- [ ] Build object matrix: profile fields, photos/media, messages/matches, likes, purchases/subscription state, settings, blocked lists, notifications.
- [ ] For each object type: A requests V's object ID (read), A modifies V's object (write), V's object referenced in A's session context.
- [ ] Vertical: any staff/moderator/admin function reachable with A's token.
- [ ] Legacy Badoo surface: `api.phtml`-style endpoints on `badoo.com`/regional hosts — parameter tampering on user IDs.
- [ ] Enumeration bar: predictable IDs alone don't qualify — demonstrate sensitive data exposure or scale (batch access), per §21.4.
- [ ] `mss_ffuf_scan` only against confirmed ID-parameterized endpoints, low rate, small wordlist.

**Record:** paired request/response (A→V object) as evidence for every hit; status `hypothesis` until PoC replays clean.
**Stage Report:** matrix (object type × read/write × result), top findings with impact (data exposed / state changed / scale), severity vs program examples.
**Stop/go:** operator reviews before Stage 4.

---

## STAGE 4 — API over-disclosure & privacy leakage (Playbook D)

**Goal:** the KU Leuven class — data the API sends that the UI hides.

**Checklist:**
- [ ] For each API response captured in Stage 3, diff fields present vs fields rendered in UI for both accounts.
- [ ] Specific targets: exact birthday vs displayed age; hidden gender/orientation; like/match status of non-matches; unblocked/blocked data; read receipts, last-seen, active status.
- [ ] Location precision: distance/filter APIs, any field carrying unrounded coordinates (regression check of the 2023 3-decimal fix); filter-based oracle behavior.
- [ ] Scale test: batch/predictable-ID access to the leaked field across many users (needed to clear the program's inference bar).
- [ ] Chat/message metadata: timestamps, delivery state, participant data beyond intended visibility.

**Record:** field-level diff table (UI value vs API value) + batch PoC where applicable.
**Stage Report:** disclosure inventory with severity rationale, scalability evidence, PII handling/deletion confirmation.
**Stop/go:** operator reviews.

---

## STAGE 5 — GraphQL & websockets (Playbooks E/F)

**Goal:** Geneva/BFF backend authz gaps.

**Checklist — GraphQL:**
- [ ] Introspection query; if enabled, dump schema (note as observation — informational alone).
- [ ] Field-suggestion leakage: misspelled fields → "Did you mean…?"; reconstruct schema if introspection disabled.
- [ ] Field-level authz: query each object-returning field as low-priv user; compare against `node(id:)` Relay alternate resolver if present.
- [ ] Alias denylist bypass on any blocked operation (`s: field`).
- [ ] Batching: only small batches to test authz/rate-counter logic — **no volume** (DoS prohibited).
- [ ] Mutation authz: `updateProfile`/delete/settings mutations with victim IDs.
- [ ] Underlying REST exposure behind GraphQL resolvers.
**Checklist — websockets (`sockets.`, `presence.`, `social.`):**
- [ ] Connect auth: token required? token in query string (logging leak)?
- [ ] Subscribe to victim channels/rooms/presence without authorization.
- [ ] Message injection/spoofing (send as another user), room IDOR.
- [ ] Presence/location data leakage beyond intended visibility.

**Record:** full frames (redact PII beyond necessity), schema dumps, authz bypass pairs.
**Stage Report:** GraphQL authz findings ranked, WS findings, schema/exposure notes.
**Stop/go:** operator reviews.

---

## STAGE 6 — Business logic & races (Playbooks C/G)

**Goal:** paid precedent class. **Bounded concurrency only (≤10 parallel, one-shot PoCs).**

**Checklist:**
- [ ] Race targets: purchase/credit application, coupon/redeem, free-limit resets (superlike/undo), trial→paid transition, message send limits.
- [ ] For each: capture clean baseline, fire bounded parallel burst, document final server state (double-credit, double-redeem, limit bypass) with timestamps.
- [ ] Payment surface (`payments.geneva-staging.*`, `ccardsus1/ccardseu1.badoo.com`): amount/currency/quantity tampering, coupon stacking, negative values, webhook signature validation (forged callback on staging only).
- [ ] Never complete real charges beyond minimal PoC; prefer staging hosts.
- [ ] Any sign of service strain → stop immediately (DoS rule).

**Record:** baseline vs raced state, timestamps, server-side evidence of duplicate/incorrect state.
**Stage Report:** race PoC results table, payment logic findings, confirmation no DoS occurred.
**Stop/go:** operator reviews.

---

## STAGE 7 — Escalation: redirects/SSRF/exposure/RCE-class (Playbooks H/I/K)

**Goal:** deeper impact paths, including the operator-requested RCE/shell hunt — realistic vectors only.

**Checklist:**
- [ ] `links.*`/`go.*`/`deeplinks.*`: open redirect, redirect→code/token leakage chains, Android intent/universal-link hijack on staging app.
- [ ] Link-preview/unfurl SSRF: force server-side fetch to internal hosts/metadata endpoints; document response difference (blind vs full).
- [ ] File upload: avatar/attachment path traversal, extension/content-type confusion, stored file execution.
- [ ] `translate.badoo.com`: injection/SSTI-class payloads in translation requests (benign canary strings only).
- [ ] Config/source exposure sweep (Playbook I): `.git`, sourcemaps, staging `.env`, verbose stacktraces, Swagger, Firebase/GCS bucket listing/ACL, CORS+credentials, debug/playground endpoints, actuator-style endpoints.
- [ ] **RCE/shell path evaluation:** if SSRF/upload/config exposure yields a path to code execution, apply the hard rule: minimal read-only proof (`id`, hostname), document, **HALT**, await operator. No further exploration, no persistence, no lateral movement.

**Record:** every step with full evidence; shell-class items flagged `CRITICAL — OPERATOR HOLD`.
**Stage Report:** escalation findings ranked by impact, explicit statement of whether any shell/RCE path was reached, exposure inventory.
**Stop/go:** operator reviews; if shell reached, operator drives next steps exclusively.

---

## STAGE 8 — Consolidation, report drafting, submission  `[HUMAN GATE]`

**Agent tasks:**
1. Assemble all `validated` findings: PoC video/screenshots, clean request/response pairs, impact statement, severity vs program examples, scope+date confirmation, PII-deletion confirmation.
2. Deduplicate against disclosed reports (bugbounty.wiki list in rescope plan §3.1) — flag likely duplicates before drafting.
3. Draft reports in program-preferred format: clear working PoC, real-world impact, no scanner-only content, no theory-only content.
4. Update `BUG_BOUNTY_RESCOPE_PLAN.md` §9 findings log to final state; write sanitized lessons into MSS playbook memory (`mss_remember` with `human-approved lesson` classification after review).
5. Produce submission queue ordered by expected band (Critical→Low) with duplicate-risk assessment.

**Operator does:** review each report, verify PoC independently, decide submit/hold/discard, submit via HackerOne (or explicitly delegate), handle triage follow-ups.

**Gate:** No submission without per-report operator approval. After submission, log program response back into MSS memory for playbook refinement.

---

## Stage Report template (agent must use every stage)

```
STAGE [n] REPORT — [date]
Scope reverified: [yes/no + page date]
Assets touched: [...]
Requests made (approx): [...]   Rate-limit signals: [none / observed → stopped]
Observations recorded: [...]    Promoted to hypothesis: [...]   Validated: [...]
Coverage vs checklist: [x/y items, skipped items + reason]
Findings log updated (rescope plan §9): [yes/no]
Blockers/unknowns hit: [...]
PII accessed: [none / details + deletion status]
Stop-condition triggered: [no / yes → describe]
RECOMMENDATION: [advance to Stage n+1 / hold / stop]   — awaiting operator go/no-go
```
