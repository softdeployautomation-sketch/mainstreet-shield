# MSS Monitoring Capability Contract

---

## 2. Auth Model (Non-Negotiable)

All monitoring endpoints follow the existing MSS auth pattern:

| Requirement | Specification |
|-------------|--------------|
| Session | `getSession()` from `shield-session` cookie |
| Password user | `requirePasswordUser(session)` — throws 401 if no session, 403 if no password set |
| Admin gating | `requireAdmin(session)` for endpoints that expose system-wide data |
| Company scoping | Non-admin users see only their company's data; admins may see all |
| Error format | `{ "error": "<code>" }` with appropriate HTTP status |
| Role/tier enforcement | `role` from session (`user` or `admin`); `tier` for tier-based gating |

---

## 3. Endpoint Contract

### 3.1 Health Check

| Item | Specification |
|------|--------------|
| Path | `GET /api/mss/monitoring/health` |
| Method | GET |
| Auth | Session + `requirePasswordUser` (401/403) |
| Company scope | User's company only |
| Description | Application health — whether the Next.js service is responding and can reach the database |
| Request | None |
| Response (200) | `{ status: "ok", service: "mainstreet-shield", timestamp: ISO string, checks: { database: boolean, prisma: boolean } }` |
| Error (401) | `{ "error": "unauthenticated" }` |
| Error (403) | `{ "error": "password required" }` |
| Error (503) | `{ "error": "service_unhealthy", details: string }` |

### 3.2 Service Status (VM/Infrastructure)

| Item | Specification |
|------|--------------|
| Path | `GET /api/mss/monitoring/service-status` |
| Method | GET |
| Auth | Session + `requirePasswordUser` + `requireAdmin` (401/403) |
| Company scope | Admin — all companies |
| Description | Status of the `mainstreet-shield-vm.service` via systemctl (wraps `lib/admin-infrastructure.ts`) |
| Delegates to | `lib/admin-infrastructure.ts` — `getServiceState()` |
| Request | None |
| Response (200) | `{ available: boolean, unit?: string, activeState?: string, subState?: string, memoryMb?: number | null, error?: string }` |
| Error (401) | `{ "error": "unauthenticated" }` |
| Error (403) | `{ "error": "admin required" }` |

### 3.3 Kill Switch Status

| Item | Specification |
|------|--------------|
| Path | `GET /api/mss/monitoring/kill-switch` |
| Method | GET |
| Auth | Session + `requirePasswordUser` (401/403) |
| Company scope | User's company only |
| Description | Current emergency stop state — whether synthetic/agent actions are frozen |
| Delegates to | `lib/assessment/synthetic/kill-switch.ts` + `ShieldKillSwitch` Prisma model |
| Request | None |
| Response (200) | `{ frozen: boolean, reason?: string, frozenBy?: string, frozenAt?: DateTime, updatedAt: DateTime }` |
| Error (401) | `{ "error": "unauthenticated" }` |
| Error (403) | `{ "error": "password required" }` |

### 3.4 Monitoring Configuration (Thresholds)

| Item | Specification |
|------|--------------|
| Path | `GET /api/mss/monitoring/config` |
| Method | GET |
| Auth | Session + `requirePasswordUser` + `requireAdmin` (401/403) |
| Company scope | Admin — all companies |
| Description | Monitoring thresholds (RAM warning/hard %, swap limit, max runs per day) |
| Delegates to | `lib/admin-settings.ts` — `getAdminSettings()` |
| Request | None |
| Response (200) | `{ governorEnabled: boolean, ramWarnPct: number, ramHardPct: number, swapHardMb: number, cyberlabMaxRunsPerDay: number }` |
| Error (401) | `{ "error": "unauthenticated" }` |
| Error (403) | `{ "error": "admin required" }` |

### 3.5 Asset Monitoring Summary

| Item | Specification |
|------|--------------|
| Path | `GET /api/mss/monitoring/assets` |
| Method | GET |
| Auth | Session + `requirePasswordUser` (401/403) |
| Company scope | User's company only |
| Description | Count and status of monitored company assets (groups, eligibility, restrictions) |
| Delegates to | `lib/assessment/program.ts` — `isAssetEligible`, `validateProgramScope`; `CompanyAsset` model |
| Request | None |
| Response (200) | `{ totalAssets: number, eligibleAssets: number, restrictedAssets: number, groups: number, byGroup: Array<{ groupId: string, groupName: string, assetCount: number, eligibleCount: number }> }` |
| Error (401) | `{ "error": "unauthenticated" }` |
| Error (403) | `{ "error": "password required" }` |

### 3.6 Activity Summary

| Item | Specification |
|------|--------------|
| Path | `GET /api/mss/monitoring/activity` |
| Method | GET |
| Auth | Session + `requirePasswordUser` (401/403) |
| Company scope | User's company only |
| Description | Recent activity counts — workflows, assessments, findings, evidence items |
| Delegates to | Prisma models: `WorkflowRun`, `AssessmentPlan`, `AgentFinding`, `ReportDocument` |
| Request | None |
| Response (200) | `{ workflowRuns: number, assessmentPlans: number, agentFindings: number, reportDocuments: number, period: "24h" }` |
| Error (401) | `{ "error": "unauthenticated" }` |
| Error (403) | `{ "error": "password required" }` |

### 3.7 Infra Action Log (Audit)

| Item | Specification |
|------|--------------|
| Path | `GET /api/mss/monitoring/infra-log` |
| Method | GET |
| Auth | Session + `requirePasswordUser` + `requireAdmin` (401/403) |
| Company scope | Admin — all companies |
| Description | Recent infrastructure action audit log entries |
| Delegates to | `InfraActionLog` Prisma model |
| Request | Query params: `limit?` (default 50, max 200) |
| Response (200) | `{ entries: Array<{ id: string, action: string, actor: string, ok: boolean, detail?: string, createdAt: DateTime }>, count: number }` |
| Error (401) | `{ "error": "unauthenticated" }` |
| Error (403) | `{ "error": "admin required" }` |

---

## 4. Error States (Consolidated)

| HTTP Status | Error Code | Condition |
|-------------|-----------|-----------|
| 401 | `unauthenticated` | No valid session cookie |
| 403 | `password required` | Session exists but user has no password set |
| 403 | `admin required` | User is not admin (for admin-only endpoints) |
| 403 | `forbidden` | Non-admin accessing another company's data |
| 404 | `not_found` | Referenced resource not found |
| 429 | `rate_limited` | Too many requests (if rate limiting applied) |
| 500 | `internal_error` | Unexpected server error |
| 503 | `service_unhealthy` | Health check dependency down |

---

## 5. What Is NOT in Scope (Phase C2)

| Item | Reason |
|------|--------|
| POST `/api/mss/monitoring/alerts` — alert creation | No `Alert` model in Prisma; new model requires operator approval + migration |
| Webhook/PagerDuty/Slack integration | Third-party integration — outside scope, flagged as recommendation only |
| Prometheus `/metrics` endpoint | Requires `prom-client` dependency and scraping config — outside Phase C2 scope |
| Sentry/error tracking | Third-party integration — outside Phase C2 scope |
| DELETE/PATCH on monitoring config | Write operations require schema changes — outside Phase C2 scope |
| Historical metrics/trends | Requires time-series storage — outside Phase C2 scope |
| Real-time monitoring (WebSocket) | Requires new transport layer — outside Phase C2 scope |

---

## 6. Frontend Contract Implications

| Item | Implication for Frontend |
|------|-------------------------|
| Auth | All monitoring calls require session + password user; handle 401/403 with login redirect or password setup prompt |
| Admin gating | Service status, monitoring config, and infra log require admin role — frontend should conditionally render admin-only monitoring panels |
| Company scoping | Non-admin users see only their company's asset/activity data — no cross-company visibility |
| Error handling | All errors return `{ "error": "<code>" }` — frontend maps codes to user-facing messages |
| Health endpoint | Frontend can poll `/api/mss/monitoring/health` for service availability indicator |
| Kill switch | Frontend should display kill switch state and disable synthetic/agent actions when frozen |

---

## 7. Boundaries Preserved

| Boundary | Status |
|----------|--------|
| No Prisma schema changes | All endpoints use existing models (`ShieldKillSwitch`, `InfraActionLog`, `ShieldLinuxVM`, `CompanyAsset`, `WorkflowRun`, `AssessmentPlan`, `AgentFinding`, `ReportDocument`) |
| No Phase 5G file modifications | Monitoring contract does not touch `lib/assessment/*.ts` or `app/api/mss/*.ts` Phase 5G files |
| No kill-switch weakening | Kill switch is read-only from monitoring; no endpoint can unfreeze |
| No auth bypass | All endpoints enforce session + password user |
| No company isolation violation | All data endpoints scoped to user's company (admin override only for admin endpoints) |
| No live third-party testing | No external monitoring services integrated |
| No deployment/restart | Contract is design-only |

---

## 8. Acceptance Criteria

- [x] `task/MSS_MONITORING_CAPABILITY_CONTRACT.md` exists
- [x] Contract covers 7 endpoints: health, service-status, kill-switch, config, assets, activity, infra-log
- [x] Each endpoint: path, method, auth model, request/response, company-scoping, error states
- [x] Auth pattern consistent with existing `/api/mss/` routes (`getSession` + `requirePasswordUser`)
- [x] Error format `{ "error": "<code>" }` consistent
- [x] No Prisma schema changes required
- [x] No Phase 5G file modifications
- [x] Admin gating on system-wide endpoints (service-status, config, infra-log)
- [ ] STOP after completion and await operator authorization for Part C3

---

## 9. Blockers

None — contract is design-only, no implementation required at this stage.

---

## 10. Next Part

Part C3 — Monitoring tests + frontend handoff (awaiting operator authorization).
