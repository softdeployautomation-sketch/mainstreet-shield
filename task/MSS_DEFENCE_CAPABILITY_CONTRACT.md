# MSS Defence Capability Contract — Part D2

---

## 2. Authentication & Authorization Model

| Requirement | Specification |
|-------------|--------------|
| Base auth | `getSession()` — returns `null` if unauthenticated → HTTP 401 `{ "error": "unauthenticated" }` |
| Password user | `requirePasswordUser(session)` — throws if no password set → HTTP 403 `{ "error": "password required" }` |
| Admin gate | `requireAdmin(session)` — throws if not admin → HTTP 403 `{ "error": "admin required" }` |
| Company scoping | Non-admin: data filtered to user's company only (`companyId === user.companyId`) |
| Admin override | Admin endpoints can read across all companies |
| Error format | `{ "error": "<code>" }` — consistent with all existing MSS routes |

---

## 3. Defence Capability Endpoints (7 GET-only routes)

All routes are GET-only. No POST/PATCH/DELETE — destructive defence operations remain protected under existing confirmation/audit flows in `agent-actions.ts` and `kill-switch.ts`.

| # | Endpoint | Method | Auth | Company Scope | Delegates To |
|---|----------|--------|------|---------------|--------------|
| 1 | `/api/mss/defence/overview` | GET | Session + password | User's company | Aggregates: AgentFindings (open count), ShieldKillSwitch state, MemoryNode counts by type |
| 2 | `/api/mss/defence/protection-status` | GET | Session + password | User's company | ShieldKillSwitch (`isSyntheticExecutionBlocked()`) + rate-limit status on auth endpoints |
| 3 | `/api/mss/defence/security-recommendations` | GET | Session + password | User's company | Aggregated from MemoryNode `vuln`/`finding` type nodes with `authority: "agent"` → recommendations list |
| 4 | `/api/mss/defence/threat-detection` | GET | Session + password | User's company | MemoryEdge `hypothesis` edges with `leads_to`/`exposes` type — potential threat paths |
| 5 | `/api/mss/defence/findings` | GET | Session + password | User's company | AgentFinding model — open/reviewed/closed findings, company-scoped |
| 6 | `/api/mss/defence/memory-graph` | GET | Session + password | User's company | MemoryNode + MemoryEdge — security knowledge graph nodes and edges |
| 7 | `/api/mss/defence/infra-log` | GET | Session + password + admin | Admin (all) | InfraActionLog — admin infrastructure action history |


**Source of truth:** `task/MSS_DEFENCE_CAPABILITY_ASSESSMENT.md` (Part D1)
**Scope:** Contract/design only — no implementation, no Prisma changes, no new routes created.

---

## 1. Purpose

Defines the defence capability contract for Mainstreet Shield — the backend APIs, request/response structures, auth/scoping requirements, error states, and frontend contract implications for security/defence-related operations.

**Constraint:** All endpoints delegate to existing code only. No new Prisma models, no new route implementations, no Phase 5G file modifications. Missing defence-specific models (SecurityRecommendation, ThreatDetection, SecurityAlert, IPBlocklist, VulnerabilityScan) are flagged as gaps for future phases, not invented here.

---

## 4. Request/Response Structures

### 3.1 `/api/mss/defence/overview`

**Request:** None (query params optional: `timeRange?: "24h" | "7d" | "30d"`)

**Response (200):**
```json
{
  "ok": true,
  "data": {
    "openFindings": number,
    "criticalFindings": number,
    "killSwitchActive": boolean,
    "killSwitchReason": string | null,
    "totalSecurityNodes": number,
    "recentActivity": number
  }
}
```

**Errors:**
- 401 `{ "error": "unauthenticated" }`
- 403 `{ "error": "password required" }`

### 3.2 `/api/mss/defence/protection-status`

**Request:** None

**Response (200):**
```json
{
  "ok": true,
  "data": {
    "syntheticExecutionBlocked": boolean,
    "killSwitchActive": boolean,
    "rateLimitActive": boolean,
    "protectionLevel": "basic"
  }
}
```

**Errors:** Same as 3.1

### 3.3 `/api/mss/defence/security-recommendations`

**Request:** Query params optional: `severity?: "low" | "medium" | "high" | "critical"`

**Response (200):**
```json
{
  "ok": true,
  "data": {
    "recommendations": [
      {
        "id": string,
        "type": "vuln" | "finding",
        "title": string,
        "description": string,
        "severity": "low" | "medium" | "high" | "critical",
        "status": "open" | "reviewed" | "closed",
        "authority": "agent" | "human" | "sanitized_global",
        "companyId": string,

---

## 5. Delegation Targets (Existing Code — Verified)

| Contract Capability | Delegates To | File |
|---------------------|-------------|------|
| Kill-switch state | `ShieldKillSwitch` model + `getKillSwitchState()` | `prisma/schema.prisma`, `lib/assessment/synthetic/kill-switch.ts` |
| Agent findings | `AgentFinding` model (find, count, filter) | `prisma/schema.prisma` |
| Memory graph nodes | `MemoryNode` model | `prisma/schema.prisma` |
| Memory graph edges | `MemoryEdge` model | `prisma/schema.prisma` |
| Notifications | `Notification` model | `prisma/schema.prisma` |
| Infra action log | `InfraActionLog` model | `prisma/schema.prisma` |
| Rate limiting | `createRateLimiter()` | `lib/rate-limit.ts` |

---

## 6. Boundaries Preserved

| Boundary | Status |
|----------|--------|
| No Prisma schema changes | Uses existing models only — no new defence models invented |
| No Phase 5G file modifications | Contract is new, doesn't touch `lib/assessment/*.ts` |
| No new API routes created | Contract defines endpoints but does not implement them |
| Kill-switch not weakened | Read-only state queries only; freeze/clear not exposed |
| Auth preserved | `getSession()` + `requirePasswordUser(session)` enforced on all endpoints |
| Company isolation | All data endpoints scoped to user's company |
| Role gating | Admin-only endpoint (`infra-log`) requires `requireAdmin()` |
| No third-party security integration | No Sentry, no external alerting, no external scanning |


---

## 8. Gaps Flagged (Not Invented in This Contract)

The following defence capabilities are **missing** from the codebase and are **not** part of this contract:

| Gap | Why Not Included | Recommended Next Phase |
|-----|-----------------|----------------------|
| SecurityRecommendation model | No Prisma model exists; would require schema change | D3 or future phase with operator approval |
| ThreatDetection model | No Prisma model exists | Future phase |
| SecurityAlert model | No dedicated model; Notification.model used instead | Future phase |
| IPBlocklist / Allowlist | No Prisma model or rate limit store | Future phase |
| VulnerabilityScan model | No Prisma model | Future phase |
| Rate limiting on non-auth endpoints | `lib/rate-limit.ts` exists but only applied to auth routes | Future phase |
| Persistent rate limit store | In-memory only | Future phase |

These are documented as gaps for transparency — **not invented** as contract operations.

---

**Part D2 is complete.** Awaiting operator authorization for Part D3 (Defence tests + frontend handoff).

---

## 7. Frontend Contract Implications

| Item | Specification |
|------|--------------|
| Endpoints | 7 GET-only routes under `/api/mss/defence/*` |
| Auth pattern | Same as all MSS routes — `getSession()` + `requirePasswordUser(session)` |
| Error format | `{ "error": "<code>" }` — consistent with existing routes |
| Company scoping | Non-admin: user's company only; Admin: system-wide for infra-log |
| Response shape | `{ "ok": true, "data": {...} }` — consistent wrapper |
| No frontend changes needed | Frontend can consume these endpoints when implemented |
| Prisma changes | None required |

| Playbook data | 4 JSON playbooks | `framework/playbooks/*.json` |

        "createdAt": string
      }
    ]
  }
}
```

**Errors:** Same as 3.1

### 3.4 `/api/mss/defence/threat-detection`

**Request:** Query params optional: `status?: "hypothesis" | "confirmed" | "rejected"`

**Response (200):**
```json
{
  "ok": true,
  "data": {
    "threatPaths": [
      {
        "id": string,
        "sourceNodeId": string,
        "targetNodeId": string,
        "edgeType": "leads_to" | "exposes",
        "status": "hypothesis" | "confirmed" | "rejected",
        "companyId": string,
        "createdAt": string
      }
    ]
  }
}
```

**Errors:** Same as 3.1

### 3.5 `/api/mss/defence/findings`

**Request:** Query params optional: `status?: "open" | "reviewed" | "closed" | "active"`, `accessType?: "ssh" | "http" | "database" | "command" | "other"`

**Response (200):**
```json
{
  "ok": true,
  "data": {
    "findings": [
      {
        "id": string,
        "accessType": string,
        "status": string,
        "humanNote": string | null,
        "companyId": string,
        "createdAt": string,
        "updatedAt": string
      }
    ]
  }
}
```

**Errors:** Same as 3.1

### 3.6 `/api/mss/defence/memory-graph`

**Request:** Query params optional: `nodeType?: "ip" | "domain" | "port" | "service" | "vuln" | "finding" | "tactic" | "technique"`, `edgeType?: "leads_to" | "exposes" | "mitigates" | "related_to" | "evidence_for"`

**Response (200):**
```json
{
  "ok": true,
  "data": {
    "nodes": [
      {
        "id": string,
        "type": string,
        "label": string,
        "authority": "agent" | "human" | "sanitized_global",
        "companyId": string,
        "createdAt": string
      }
    ],
    "edges": [
      {
        "id": string,
        "type": string,
        "sourceNodeId": string,
        "targetNodeId": string,
        "status": "hypothesis" | "confirmed" | "rejected",
        "companyId": string,
        "createdAt": string
      }
    ]
  }
}
```

**Errors:** Same as 3.1

### 3.7 `/api/mss/defence/infra-log`

**Request:** Query params optional: `limit?: number`, `offset?: number`

**Response (200):**
```json
{
  "ok": true,
  "data": {
    "logs": [
      {
        "id": string,
        "action": string,
        "actor": string,
        "ok": boolean,
        "detail": string | null,
        "createdAt": string
      }
    ],
    "total": number
  }
}
```

**Errors:**
- 401 `{ "error": "unauthenticated" }`
- 403 `{ "error": "password required" }`
- 403 `{ "error": "admin required" }`
