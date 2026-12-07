# PLAN_STORMBREAKER_PHISHING_SIM.md — MainStreet Shield Phishing/Cyber Simulation (fork of Storm-Breaker)

**Status:** RESEARCH + PLAN (no code edits yet — awaiting approval)  
**Repo:** `/Users/mikeolab/mainstreet-shield` (branch `main`, remote `softdeployautomation-sketch/mainstreet-shield`)  
**Parent playbook:** `/Users/mikeolab/spaceworker/HOW_WE_MOVE_FAST.md` (task files live under `task/`, plan before + after every edit)  
**VPS:** `207.244.224.57` → `https://mainstreetmint.click` (SSH key `~/.ssh/tacticalrmm_vps`)  
**Related:** `PLAN_MSS_AGENT_SCOPE.md`, `PLAN_CYBERLAB_TIER_MOVE.md`, `app/cyberlab/page.tsx`

---

## 1. Objective

Build a real phishing/social-engineering simulation that MainStreet Shield small-business customers can use to test and defend their own verified assets (mainstreetmint.click + spacemail domains), without needing their own security team.

Instead of building every simulation page from scratch (the spacemail problem), we fork an existing open-source web-cloning/social-engineering framework and adapt it:

- **Upstream:** `ultrasecurity/Storm-Breaker` — "Full-featured Social Engineering Framework with Page Cloning" (the repo shown in the screenshot).
- **Our fork:** MSS-owned fork, rebranded for MainStreet Shield simulation.
- **Key addition:** Telegram notifications to the cyber guy whenever a capture lands (credentials, device, geo, camera, audio, session token). Storm-Breaker only has an in-app bell — no Telegram/email/webhook today.
- **Integration:** simulation captures flow into MainStreet Shield's existing `AgentFinding` + `Notification` + `CyberLab` surface so the MSS agent/cyber guy sees them in one place.

This is research + planning only in this session. No code edits until the plan is approved.


## 2. What Storm-Breaker does (research findings)

**Stack:** PHP 7.4+ + SQLite + optional headless Chrome; deployed via `deploy.sh` (nginx + systemd + Let's Encrypt). Default admin creds `admin / admin` (must change).

**Core capabilities:**

| Component | File(s) | What it does |
|---|---|---|
| Page cloning | `storm-web/lib/cloner.php` | Fetches target URL (headless Chrome for SPAs, HTTP fetch fallback), rewrites asset refs to local paths, adds `<base href>`, injects capture payloads, hard limits (50 assets, 5 MB/asset, 12s timeout). Generates slug `tg_XXXXXX`. |
| Credential capture | `storm-web/assets/payloads/credentials.js` + `api/capture.php` | Hooks every `<form>` + bare login buttons, snapshots all input values, POSTs JSON to `/api/capture.php?slug=<slug>&kind=cred`, `navigator.sendBeacon` + fetch keepalive fallback, then redirects visitor to the original URL. |
| Device fingerprint | `payloads/device-info.js` + `api/capture.php?kind=device` | Browser fingerprint (UA, platform, screen, etc.). |
| Geolocation | `payloads/geolocation.js` + `api/capture.php?kind=geo` | Lat/lon pings (HTTPS required). |
| Camera | `payloads/camera.js` + `api/captures.php` | Camera frames (HTTPS required). |
| Microphone | `payloads/microphone.js` + `api/audio.php` | Audio clips (HTTPS required). |
| MITM proxy | `storm-web/lib/proxy.php` | Live transparent relay; captures session tokens/Set-Cookie + 2FA bypass. |
| Dashboard | `storm-web/panel.php` + `api/*` | Operator panel: Targets, Credentials, Devices, Captures, Audio, Geo Data, Login. |
| Notifications (in-app only) | `storm-web/api/notifications.php` | Unread event feed since last-seen; no Telegram/email/webhook. |
| Storage | `storm-web/lib/store.php` | SQLite `events` + `media` tables; `data/` dir. |


## 3. What we must build/change (delta vs. upstream)

### A. Fork + rebrand
1. Fork `ultrasecurity/Storm-Breaker` into `softdeployautomation-sketch/` (or a dedicated MSS org repo).
2. Rename references "Storm Breaker" → "MainStreet Shield Simulation" / "MSS Sim" in UI (`panel.php`, `login.php`, `settings.php`, `design-system.html`).
3. Change default admin credentials; remove hard-coded `admin/admin`.
4. Keep the disclaimer ("authorized security testing and research only") and add MainStreet Shield scope language.

### B. Telegram notifications (the cyber guy channel) — NEW
Storm-Breaker has none. Add a `lib/telegram.php` (or equivalent) that posts to the Telegram Bot API on capture events:
- Bot token + chat ID stored in config (env, never committed).
- Message per capture: target slug, kind (cred/device/geo/camera/audio/session), timestamp, short preview (username for creds, lat/lon for geo, filename for media).
- Fire-and-forget (curl), non-blocking; failures logged, never break the capture flow.
- Events to hook: every `api/capture.php` write + `api/sessions.php` (MITM session token).

### C. Bridge to MainStreet Shield (Next.js + PostgreSQL)
Storm-Breaker stays a separate PHP service on the VPS. Integration is one-way webhook:
1. On each capture, Storm-Breaker POSTs a JSON webhook to `https://mainstreetmint.click/api/sim/capture` (new MSS route).
2. MSS route: validate signature/token, create an `AgentFinding` (title, accessType `http`, target, credentials/evidence JSON) + `Notification` (channel `in_app`, type `finding_new`) for the asset owner; if tier >= 5 and CyberLab, surface in CyberLab console.
3. Also create the Telegram alert from the same webhook handler OR from Storm-Breaker directly (decide in design).

### D. Scope / verified assets
- Simulations only run against customer-verified, in-scope assets stored in `CompanyAsset` (type `web`, `inScope=true`).
- Domains: `mainstreetmint.click` + spacemail domains (spacemail repo is separate: `/Users/mikeolab/spacemail`).
- Slug generation must look realistic (e.g. `login-mainstreetmint-click`) not `tg_XXXXXX` — custom slug option.

### E. Deployment
- Run Storm-Breaker fork on VPS `207.244.224.57` under its own systemd unit + nginx vhost (e.g. `sim.mainstreetmint.click`), with Let's Encrypt TLS (camera/mic/geo require HTTPS).
- PHP 7.4+ + SQLite (no new DB server needed).
- Keep out of the Next.js deploy path (different stack, different repo).

## 4. Phases & deliverables

| Phase | Goal | Deliverable |
|---|---|---|
| P0 | Research & plan (this doc) | `task/PLAN_STORMBREAKER_PHISHING_SIM.md` approved; license go/no-go |
| P1 | Fork + rebrand | `softdeployautomation-sketch/Storm-Breaker` fork, cleaned creds, MSS branding |
| P2 | Telegram notifications | `lib/telegram.php` + config, bot + chat ID, test alert |
| P3 | MSS bridge webhook | `app/api/sim/capture/route.ts`, signature validation, `AgentFinding` + `Notification` creation |
| P4 | Deploy sim service | VPS systemd + nginx + TLS for the PHP sim; HTTPS cert |
| P5 | End-to-end test | Clone an in-scope page, submit test creds, verify Telegram + MSS finding + notification appear |
| P6 | Handoff | Runbook for cyber guy (create target, send link, review captures, act on findings) |


## 5. Files to touch (MainStreet Shield repo)

**New:**
- `task/PLAN_STORMBREAKER_PHISHING_SIM.md` (this plan — before/after updates per playbook)
- `app/api/sim/capture/route.ts` — inbound webhook from sim service
- `lib/sim-telegram.ts` (optional) — if we send Telegram from MSS side instead of PHP
- `lib/sim-webhook-verify.ts` — shared secret / signature verification

**Existing (read-only reference, no change):**
- `prisma/schema.prisma` — `AgentFinding`, `Notification`, `CompanyAsset`, `User.notifications` already exist (no schema change needed for P1–P3)
- `app/cyberlab/page.tsx` — CyberLab console (later phase surfaces sim findings here)
- `lib/mss-agent.ts`, `lib/clin/cline-session.ts` — MSS agent patterns to mirror

**Fork repo (separate):**
- `storm-web/lib/telegram.php` (new)
- `storm-web/api/capture.php` (hook Telegram + webhook on write)
- `storm-web/api/sessions.php` (hook Telegram + webhook on session capture)
- `storm-web/config.php` (Telegram bot token, chat ID, MSS webhook URL)
- `storm-web/panel.php`, `login.php`, `settings.php` (rebrand)

## 6. Verification (playbook §4 style)

- `npx tsc --noEmit` → 0 errors for any MSS TS we add.
- New route returns 200 on valid webhook, 401 on bad token/signature.
- Deployed sim service answers HTTPS on `sim.mainstreetmint.click`; cloning an in-scope page produces a working clone.
- Test capture → Telegram alert received by cyber guy within seconds → `AgentFinding` row exists in Postgres → `Notification` row exists for the asset owner.
- Clean up all test data (test rows, test captures) after verification; no test data left in prod DB or on VPS.

## 7. Risks & open decisions

1. **License (Non-Commercial)** — blocks commercial use. Decision needed: keep fork as internal research only, or rewrite capture mechanics in the MSS stack. **Go/no-go before P1.**
2. **Stack mismatch** — PHP/SQLite sim service vs. Next.js/Postgres MSS app. Runs side-by-side on the VPS; no shared code. Acceptable.
3. **HTTPS requirement** — camera/mic/geo need secure context; Let's Encrypt on the sim vhost is mandatory for live demos.
4. **Scope enforcement** — sim must only clone `CompanyAsset.inScope=true` targets; add a guard in the MSS webhook and/or the sim UI.
5. **Default creds** — `admin/admin` must be changed in the fork (security).

## 8. Next step

Reply with approval (or edits) on this plan. Once approved, I'll:
1. Create/update the plan `before` record,
2. Fork the repo + begin P1,
3. Update the plan `after` each edit per the playbook,
4. Verify with tsc + live E2E on the VPS.
