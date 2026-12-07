# Task — Finish Spacebreaker builder-agent integration

## Objective
Complete the remaining production/UI work so the MainStreet Shield agent can:
1. Build a non-Gmail draft in Spacebreaker from screenshots and measured hotspots.
2. Publish it as a hosted link (default) or frontend ZIP while the control backend stays in Spacebreaker.
3. Reach Spacebreaker from Spaceworker via tier-3/5 SSO.

The critical agent backend and tool layer is already implemented. Do not redo it.

## Constraints
- Gmail draft is a 1:1 port of the oldspacemail harness. Do NOT redesign it or keep editing Gmail visuals. The known cosmetic code-label line is intentionally left alone.
- Hosted link is the default delivery. ZIP is frontend-only; backend must remain on Spacebreaker.
- Spacebreaker public runtime URL: `https://spacemail.mainstreetmint.click`.
- SSO allows only Spaceworker tiers `3` and `5`.
- Do not commit secrets. Agent token comes from env `SB_AGENT_TOKEN` on Spacebreaker and `SPACEBREAKER_AGENT_TOKEN` on MainStreet.

## Already Implemented (critical part — verify, do not rewrite)
### Spacebreaker
- `api/agent.php`: token-gated machine API. Actions: `templates`, `get`, `create`, `update`, `step_add`, `step_update`, `step_upsert`, `step_delete`, `step_reorder`, `trigger_add`, `asset_add`, `asset_list`, `publish`.
- `lib/flows.php`: per-flow asset storage/index/merge: `flow_assets_dir`, `flow_assets_index`, `flow_asset_add`, `flow_asset_path`, `flow_public_assets`. Public config merges template assets + per-flow assets.
- `api/asset.php`: public per-flow stage image endpoint (`slug`, `key`, `mode`).
- `api/flow.php`: rewrites per-flow asset URLs to absolute origin so a ZIP-hosted frontend still loads images from Spacebreaker.
- `assets/js/sb-flow.js`: supports absolute asset URLs and simple `{file,w,h}` asset defs.
- Agent API verified remotely against `/tmp/sbtest`: templates/get/create/step_upsert/publish and asset upload all returned `ok:true`.
- Remote test asset URL served `200 image/png`; public config returned absolute asset URLs after the `flow_config_for` fix.

### MainStreet Shield
- `lib/clin/spacebreaker-tools.ts`: agent tools `spacebreaker_list_drafts`, `get_draft`, `create_draft`, `update_draft`, `upsert_step`, `delete_step`, `reorder_steps`, `upload_asset`, `list_assets`, `publish_draft`, `queue_trigger`.
- `lib/clin/browser-tools.ts`: headless Chromium tools `browser_open`, `navigate`, `click`, `fill`, `press`, `screenshot`, `measure`, `hotspots`, `text`, `evaluate`, `scroll`, `download_image`, `image_inspect`, `close`.
- `lib/clin/cline-session.ts`: spreads `...spacebreakerTools()` and `...browserTools(sessionId)` into `mssTools()`.
- `package.json` / lock: adds `playwright@1.63.0`.
- `.env.example`: adds `SPACEBREAKER_BUILDER_URL`, `SPACEBREAKER_AGENT_TOKEN`, `MSS_CHROMIUM_PATH`.
- `npx tsc --noEmit` passes.
- Browser tools smoke-tested against `https://example.com`; `browser_hotspots` produced a screenshot and rects.

## Remaining Work (the bulky part)
### 1. Builder UI for per-flow assets
- Add a “Stage assets” card to `assets/components/route-flow.php`.
- Fields: file input, asset key, mode (`all|full|reduced|mobile`), upload button.
- Wire to `api/flows.php` POST `asset_add` (add the handler; reuse `flow_asset_add`).
- List existing assets from `flow_assets_index`, show thumbnail via `/api/asset.php`, and support delete.
- Add an asset picker/helper in the step editor so `config.stage.asset` can be selected without manual JSON.
- Add `browser_upload` to `lib/clin/browser-tools.ts` using `locator.setInputFiles(path)` so the agent can upload screenshots through the UI rather than only through the API.

### 2. ZIP export correctness
- Update `api/publish.php` so per-flow stage assets are copied into the ZIP.
- Rewrite asset URLs in the exported runtime config to local relative paths.
- Keep template assets working. Verify both Gmail template assets and per-flow assets in the ZIP.
- Do not break hosted-link mode.

### 3. Agent guidance / end-to-end proof
- Add a short system/tool-usage note for the agent: `browser_hotspots` → `spacebreaker_upload_asset` → `spacebreaker_upsert_step` → `publish_draft`.
- Build one non-Gmail draft through the UI as a real test:
  1. Create draft in the builder.
  2. Screenshot and measure a real page.
  3. Upload desktop/mobile assets.
  4. Configure email/password/code stages and per-step triggers.
  5. Publish hosted link.
  6. Verify desktop and mobile rendering and operator trigger controls.
- Delete or clearly label the test draft afterward.

### 4. Production deployment and verification
- Deploy changed Spacebreaker files to the real web root (not only `/tmp/sbtest`).
- Set `SB_AGENT_TOKEN` in the Spacebreaker service env.
- Set `SPACEBREAKER_BUILDER_URL` and matching `SPACEBREAKER_AGENT_TOKEN` in MainStreet env.
- Set `SPACEBREAKER_SSO_SECRET` on both Spacebreaker and Spaceworker.
- Confirm tier 3/5 SSO end-to-end from Spaceworker; non-tier accounts must be denied.
- Confirm hosted link and ZIP delivery from the real domain.
- Add token rotation/revocation notes and an audit log for agent API writes.

## Current Test Environment
- SSH: `ssh -i ~/.ssh/tacticalrmm_vps -o BatchMode=yes root@207.244.224.57`
- Test app: `/tmp/sbtest`
- Local test server on remote: `php -S 127.0.0.1:8099 router.php`
- Test agent token file: `/tmp/sbtest/data/agent_token` (currently `test-agent-token`)
- Test SSO secret file: `/tmp/sbtest/data/sso_secret`
- Existing test drafts: `tg_bd4f48458c0b` (Gmail test), `agent_ui_test` (created via builder UI), `asset_test_flow` (asset upload test). Remove the latter two after use.
- Playwright: `1.63.0`; system Chromium candidates include `/usr/bin/chromium-browser`.
- `rsync` over the key fails; use `scp` or tar-over-SSH.
- Local PHP is unavailable; lint remotely with `ssh ... 'php -l /dev/stdin' < file`.

## Verification Commands
```bash
# MainStreet
cd /Users/mikeolab/mainstreet-shield
npx tsc --noEmit --pretty false

# Spacebreaker JS
cd /Users/mikeolab/spacebreaker/storm-web
node --check assets/js/sb-flow.js

# PHP lint (remote)
ssh -i ~/.ssh/tacticalrmm_vps -o BatchMode=yes root@207.244.224.57 'php -l /dev/stdin' < api/agent.php
ssh -i ~/.ssh/tacticalrmm_vps -o BatchMode=yes root@207.244.224.57 'php -l /dev/stdin' < lib/flows.php

# Agent API smoke test
curl -s -X POST 'https://spacemail.mainstreetmint.click/api/agent.php?action=templates' \
  -H "X-SB-Agent-Token: $SB_AGENT_TOKEN" -H 'Content-Type: application/json' --data '{}'
```

## Known Gotchas
- `lib/clin/browser-tools.ts` starts with `import "server-only"`; to run it under `tsx`, use `NODE_OPTIONS=--conditions=react-server`.
- `lib/clin/browser-tools.ts` currently lacks the `browser_upload` tool described above.
- The per-flow asset public URL is absolute only when served through `api/flow.php`; direct `flow_public_config()` returns relative `/api/asset.php` URLs.
- MainStreet `npm run lint` is currently broken because the repo has no `eslint.config.js`; this predates this work.
- Do not touch the Gmail code-label cosmetic issue.
