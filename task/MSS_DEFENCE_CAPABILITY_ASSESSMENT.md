# MSS Defence Capability Assessment — Part D1

## Summary

**Finding:** No dedicated defence capability layer exists in the Mainstreet Shield codebase. There are no `/api/mss/defence/*` routes, no `lib/defence/` service modules, and no defence-specific Prisma models. Defence-adjacent infrastructure exists but is fragmented across auth rate limiting, kill switch, agent findings, memory graph, and notifications.

## Existing Defence-Adjacent Infrastructure

### 1. Rate Limiting (PARTIALLY IMPLEMENTED)

| Item | Status | Details |
|------|--------|---------|
| `lib/rate-limit.ts` | EXISTS | In-memory sliding-window limiter `createRateLimiter(windowMs, max)`; `getClientIp()` (x-forwarded-for → x-real-ip → "unknown"); cleanup every 5 min / 1-hour retention |
| Login rate limit | IMPLEMENTED | 5 requests/IP/15min on `app/api/auth/login/route.ts` |
| Signup rate limit | IMPLEMENTED | 3 requests/IP/15min on `app/api/auth/signup/route.ts` |
| Password change rate limit | IMPLEMENTED | 5 requests/IP/15min on `app/api/auth/settings/password/route.ts` |
| Rate limit on non-auth endpoints | MISSING | No rate limiting on assessment, workflow, report, or MSS agent routes |
| Persistent rate limit store | MISSING | In-memory only; state lost on VPS restart |

### 2. Kill Switch (EXISTS)

| Item | Status | Details |
|------|--------|---------|
| `ShieldKillSwitch` Prisma model | EXISTS | `frozen`, `reason`, `frozenBy`, `frozenAt` fields |
| `lib/assessment/synthetic/kill-switch.ts` | EXISTS | `getKillSwitchState()`, `freezeKillSwitch()`, `clearKillSwitch()`, `isSyntheticExecutionBlocked()`, `isAuthorizedForKillSwitch()` |
| Scope: synthetic execution only | LIMITED | Kill switch blocks synthetic tests, not general API access or workflow execution |

### 3. Agent Findings — Security Evidence Store (EXISTS)

| Item | Status | Details |
|------|--------|---------|
| `AgentFinding` Prisma model | EXISTS | Stores security findings: credentials (encrypted), evidence, accessType (ssh|http|database|command|other), status (open|reviewed|closed|active), humanNote |
| Company-scoped | YES | `companyId` FK on AgentFinding |
| Human-gated review | YES | Agent creates with status "open", human reviews before agent can pivot |

### 4. Memory Graph — Security Knowledge Base (EXISTS)

| Item | Status | Details |
|------|--------|---------|
| `MemoryNode` Prisma model | EXISTS | Node types: ip, domain, port, service, vuln, finding, tactic, technique; authority: agent|human|sanitized_global; company-scoped |
| `MemoryEdge` Prisma model | EXISTS | Edge types: leads_to, exposes, mitigates, related_to, evidence_for; hypothesis|confirmed|rejected status |
| `MemoryReview` Prisma model | EXISTS | Human confirm/reject of edges |

### 5. Notifications — Alerting (PARTIAL)

| Item | Status | Details |
|------|--------|---------|
| `Notification` Prisma model | EXISTS | Types: workflow_approval, scan_complete, finding_new, system_alert; channels: email, in_app |
| `system_alert` type | EXISTS | Can be used for security alerts but no dedicated alerting rules engine |
| `NotificationPreference` | EXISTS | Per-user opt-out for email/in_app per type |

### 6. Audit Logging (PARTIAL)

| Item | Status | Details |
|------|--------|---------|
| `InfraActionLog` Prisma model | EXISTS | Append-only log: action, actor, ok, detail; no FKs |
| Scope: admin infrastructure only | LIMITED | Covers service control actions, not general security events |

### 7. Program Rate Limits (SCHEMA FIELD ONLY)

| Item | Status | Details |
|------|--------|---------|
| `Program.rateLimits` Json field | EXISTS in schema | Field defined but no service layer consumes it |

### 8. Synthetic Playbooks (EXISTS — Defence-Related)

| File | Status | Details |
|------|--------|---------|
| `framework/playbooks/bola-synthetic.json` | EXISTS | BOLA (Broken Object Level Authorization) synthetic test |
| `framework/playbooks/auth-session-synthetic.json` | EXISTS | Authentication session synthetic test |
| `framework/playbooks/access-control-synthetic.json` | EXISTS | Access control synthetic test |
| `framework/playbooks/input-validation-synthetic.json` | EXISTS | Input validation synthetic test |

## Missing Defence Capabilities

| Capability | Status | Gap |
|------------|--------|-----|
| `/api/mss/defence/*` routes | MISSING | No defence API routes exist |
| `lib/defence/` service layer | MISSING | No defence service modules |
| SecurityRecommendation model | MISSING | No model for security recommendations |
| ThreatDetection model | MISSING | No threat detection / anomaly detection model |
| IPBlocklist / Allowlist model | MISSING | No IP-based access control |
| VulnerabilityScan model | MISSING | No vulnerability scan result storage |
| SecurityAlert model | MISSING | No dedicated security alert (beyond generic Notification) |
| Automated remediation actions | MISSING | No remediation playbook execution |
| Rate limiting on non-auth endpoints | MISSING | Assessment, workflow, report, MSS agent routes unprotected |
| Persistent rate limit store | MISSING | In-memory only |
| Security dashboard data endpoint | MISSING | No aggregated security status endpoint |
| Defence capability contract | MISSING | Part D2 will define this |

## Boundaries Preserved (D1 Assessment Only)

- No Prisma schema changes — assessment only
- No Phase 5G file modifications
- No new API routes created
- No implementation — findings only
- No third-party security integration

## Recommendations for D2 (Defence Capability Contract)

Based on this assessment, D2 should consider:

1. **Defence API routes** under `/api/mss/defence/*` with company scoping
2. **SecurityRecommendation service** — generate and track security recommendations
3. **Rate limiting extension** — apply to non-auth MSS endpoints
4. **SecurityAlert model** — dedicated security alerting with severity levels
5. **Defence dashboard endpoint** — aggregated security status (protection status, active threats, recent findings)
6. **Integration with existing infrastructure** — delegate to kill-switch, agent findings, memory graph, notifications where applicable

**Part D1 is complete.** Awaiting operator authorization for Part D2 (Defence capability contract).