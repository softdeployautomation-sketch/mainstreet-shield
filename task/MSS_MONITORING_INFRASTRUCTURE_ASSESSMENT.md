# MSS Monitoring Infrastructure Assessment (Part C1)

**Date:** Assessment of existing monitoring infrastructure in the Mainstreet Shield codebase  
**Status:** Assessment complete — no implementation performed  
**Next:** Part C2 — Monitoring capability contract (pending operator authorization)

---

## 1. Executive Summary

The MSS codebase has **no dedicated monitoring system**. There is no health check endpoint for the Next.js application itself, no metrics endpoint (Prometheus, etc.), no alerting system, and no error tracking (no Sentry). 

Existing monitoring-adjacent pieces are limited to:
- **Admin infrastructure API** — service state + system stats via systemctl
- **Kill switch** — emergency stop mechanism
- **Admin settings** — monitoring thresholds (RAM warnings, etc.)
- **VM status endpoint** — Linux VM start/stop/status

These are operational/admin tools, not a monitoring capability for observability, alerting, or dashboarding.
## 2. Existing Monitoring Infrastructure

### 2.1 Admin Infrastructure API

**File:** `app/api/admin/infrastructure/route.ts`  
**Auth:** Admin-only (`requireAdmin`) or service token (`MAINSTREET_SERVICE_TOKEN`)

**GET `/api/admin/infrastructure`** returns:
| Field | Description |
|-------|-------------|
| `service` | Service state from `getServiceState()` (activeState, subState, memoryMb, available, error) |
| `vms` | List of `shieldLinuxVM` records (id, userEmail, label, state, ramMb, vcpu, diskGb, startedAt, stoppedAt) |
| `stats.usersByTier` | User count grouped by tier |
| `stats.runningVms` | Count of running VMs |
| `stats.findings` | Count of `agentFinding` records |
| `stats.workflows` | Count of `workflow` records |
| `stats.agentSessions` | Count of `mssAgentSession` records |
| `killSwitch` | Kill switch state (frozen, reason, frozenAt) |

**POST `/api/admin/infrastructure`** controls:
| Action | Effect |
|--------|--------|
| `start`/`stop`/`restart` | Controls `mainstreet-shield-vm.service` via systemctl |
| `freeze`/`unfreeze` | Toggles `shieldKillSwitch.frozen` |

Every POST action creates an `infraActionLog` audit entry.

### 2.2 Service State Module

**File:** `lib/admin-infrastructure.ts`  
**Purpose:** Wraps `mainstreet-shield-vm.service` via systemctl (singleton shield-lab VM service — deliberately NOT the Next.js app service)

Functions:
- `getServiceState(): Promise<ServiceState>` — queries systemctl for Id, ActiveState, SubState, MemoryCurrent
- `controlService(action: "start"|"stop"|"restart"): Promise<{ok, service?, error?}>` — service control

`ServiceState` interface: `available`, `unit`, `activeState`, `subState`, `memoryMb`, `error`

### 2.3 Admin Settings

**File:** `lib/admin-settings.ts`  
Returns default monitoring thresholds:
| Setting | Value | Purpose |
|---------|-------|---------|
| `governorEnabled` | `true` | Resource governor enabled |
| `ramWarnPct` | `70` | RAM warning threshold (%) |
| `ramHardPct` | `85` | RAM hard limit (%) |
| `swapHardMb` | `512` | Swap hard limit (MB) |
| `cyberlabMaxRunsPerDay` | `10` | Max cyberlab runs per day |

These are hardcoded defaults — no `AdminSetting` database table exists yet.

### 2.4 Kill Switch (Emergency Stop)

**File:** `lib/assessment/synthetic/kill-switch.ts`  
**Purpose:** Emergency stop for synthetic execution

The kill switch is also persisted via `shieldKillSwitch` Prisma model and toggled through the admin infrastructure API (`freeze`/`unfreeze`).

### 2.5 VM Status Endpoint

**File:** `app/api/shield/linux-vm/status/route.ts`  
**Purpose:** Get Linux VM status (started/stopped state)

Related: `app/api/shield/linux-vm/start/route.ts`, `app/api/shield/linux-vm/stop/route.ts`

### 2.6 Agent Event Stream

**File:** `app/api/mss/agent/events/route.ts`  
**Purpose:** Agent event stream — could be used for activity monitoring but is primarily an agent communication channel

### 2.7 Prisma Models Related to Monitoring/Infrastructure

From `prisma/schema.prisma`:
| Model | Purpose |
|-------|---------|
| `shieldKillSwitch` | Emergency stop state (frozen, reason, frozenBy, frozenAt) |
| `shieldLinuxVM` | Linux VM records (state, ramMb, vcpu, diskGb, etc.) |
| `infraActionLog` | Audit log for infrastructure actions |
| `shieldSettings` | Settings storage (not yet used for monitoring config) |
| `agentFinding` | Agent findings (counted in stats) |
| `mssAgentSession` | Agent sessions (counted in stats) |
| `workflow` | Workflow records (counted in stats) |
| `user` | User records (grouped by tier in stats) |

---

## 3. What Does NOT Exist (Gaps)

### 3.1 No Application Health Endpoint

There is **no `/health` or `/api/health` route** for the Next.js application itself. The service state monitoring (`getServiceState()`) only covers the `mainstreet-shield-vm.service` systemd unit, not the Next.js app (`mainstreet-shield.service`).

### 3.2 No Metrics Endpoint

No Prometheus metrics endpoint, no `/metrics` route, no metrics collection library.

### 3.3 No Alerting System

No alerting, no notification channels (email, Slack, Teams, webhook), no alert rules, no alert thresholds beyond hardcoded admin settings defaults.

### 3.4 No Error Tracking

No Sentry, no error tracking, no crash reporting, no exception monitoring.

### 3.5 No Monitoring Dashboard

No monitoring dashboard page, no observability UI, no real-time status display for operators.

### 3.6 No Endpoint Monitoring

No synthetic endpoint monitoring, no uptime checks, no response time tracking for API routes.

### 3.7 No Activity Monitoring Beyond Counts

The admin infrastructure API counts records (findings, workflows, agent sessions) but does not track activity patterns, error rates, or performance metrics over time.

### 3.8 No Database-Driven Monitoring Configuration

`shieldSettings` model exists but `lib/admin-settings.ts` returns hardcoded defaults — no database-backed settings retrieval.

---

## 4. Assessment Findings Summary

| Area | Status | Details |
|------|--------|---------|
| Application health check | **ABSENT** | No `/health` or `/api/health` route |
| Metrics collection | **ABSENT** | No Prometheus or metrics endpoint |
| Alerting | **ABSENT** | No alert rules, notification channels |
| Error tracking | **ABSENT** | No Sentry or error tracking |
| Service state monitoring | **PARTIAL** | `getServiceState()` covers `mainstreet-shield-vm.service` only, not Next.js app |
| System stats | **PARTIAL** | Admin infrastructure API provides point-in-time counts |
| Kill switch / emergency stop | **EXISTS** | `shieldKillSwitch` model + admin API freeze/unfreeze |
| VM status/control | **EXISTS** | `/api/shield/linux-vm/*` routes + systemctl control |
| Monitoring thresholds | **PARTIAL** | Hardcoded defaults in `lib/admin-settings.ts`, not database-driven |
| Audit logging for infra actions | **EXISTS** | `infraActionLog` model, written on every POST to admin infrastructure |

---

## 5. Recommendations for Part C2 (Capability Contract)

For C2, the monitoring capability contract should consider:

1. **Application health endpoint** — `GET /api/mss/monitoring/health` returning app status, database connectivity, service state
2. **Monitored assets overview** — list of monitored assets with status
3. **Endpoint status** — API route health/synthetic checks
4. **Alerts** — active alerts with severity, acknowledgment state
5. **Activity** — recent activity feed (findings, workflows, agent sessions)
6. **Configuration** — monitoring thresholds retrieved from database (`shieldSettings`) rather than hardcoded

**Important:** Any recommendation requiring Prisma schema changes must be flagged for explicit operator approval before implementation.

---

## 6. Boundaries Preserved

- No Prisma schema changes (assessment only)
- No modifications to Phase 5G files
- No new API routes created (assessment only)
- No third-party monitoring integration (Sentry/Prometheus) — flagged as recommendation only
- No deployment or restart

---

## 7. Next Part

**Part C1 complete.** Awaiting operator authorization for Part C2 — Monitoring capability contract (define the contract based on this assessment).