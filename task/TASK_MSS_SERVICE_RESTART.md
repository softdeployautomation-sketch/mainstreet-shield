# MSS Service Restart — Agent Runbook

**Service:** `mainstreet-shield.service` (MainStreet Shield Next.js App)
**VPS:** `207.244.224.57` — `ssh -i ~/.ssh/tacticalrmm_vps root@207.244.224.57`
**WorkingDirectory:** `/opt/mainstreet-shield`
**ExecStart:** `/usr/bin/npm start` → `next start -p 3000`
**Port:** `3000` (verify with `curl -s -o /dev/null -w '%{http_code}' http://localhost:3000/`)

## ⚠️ Golden rule — never just `systemctl restart` without a build

`next start` requires a production `.next` build containing a `BUILD_ID` file. If you restart after a code/deploy change without building, the service crash-loops with:
`Error: Could not find a production build in the '.next' directory.`

## Correct restart sequence (run on the VPS as root)

```bash
set -e
cd /opt/mainstreet-shield

# 1. Stop any crash-looping instance
systemctl stop mainstreet-shield.service

# 2. Remove stale/broken build output
rm -rf .next

# 3. Install deps
npm ci

# 4. Load env + regenerate Prisma client
set -a; source .env; set +a
npx prisma generate

# 5. Build production Next.js app
npm run build

# 6. Verify build artifact exists
cat .next/BUILD_ID

# 7. Start the service
systemctl start mainstreet-shield.service

# 8. Verify it stays up and answers HTTP 200
sleep 5
systemctl is-active mainstreet-shield.service   # expect: active
curl -s -o /dev/null -w 'HTTP %{http_code}\n' http://localhost:3000/   # expect: HTTP 200
ss -tlnp | grep ':3000'                        # expect: next-server listening on *:3000
```

## If it still fails

- `journalctl -u mainstreet-shield.service -n 50 --no-pager` for the crash reason
- `systemctl status mainstreet-shield.service --no-pager -l` for process state
- Port 3000 not listening ⇒ build failed or service exited; check `.next/BUILD_ID` exists
