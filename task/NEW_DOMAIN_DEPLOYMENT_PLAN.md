# MainStreet Shield — New-Domain Deployment Plan

**Status:** PLAN — AWAITING OPERATOR APPROVAL  
**Backend owner:** This agent  
**Frontend owner:** Independent UI/UX agent (STEPS-MSS-UI-UX-REDESIGN.md)  
**VPS:** `207.244.224.57`, service `mainstreet-shield.service` active, `HTTP 200`  
**Current domain:** `mainstreetmint.sbs` (Cloudflare, 9 DNS records)  
**Current app domain:** `mainstreetmint.click` (NEXTAUTH_URL, RESEND_FROM)  
**New domain placeholder:** `NEW_DOMAIN` (operator will supply actual domain)

---

## Part A: DNS Records to Add for NEW_DOMAIN

Based on the existing `mainstreetmint.sbs` Cloudflare zone (9 records shown in screenshot), the following records should be created for `NEW_DOMAIN`. Replace `NEW_DOMAIN` with the actual domain supplied by the operator.

### A Record — Application (pointed to VPS IP)

| Name | Type | Content | Proxy status | Notes |
|------|------|---------|--------------|-------|
| `NEW_DOMAIN` | A | `207.244.224.57` | DNS only | Root domain → VPS |
| `www.NEW_DOMAIN` | A | `207.244.224.57` | DNS only | www subdomain → VPS |

### AAAA Record — IPv6 (if VPS supports IPv6)

| Name | Type | Content | Proxy status | Notes |
|------|------|---------|--------------|-------|
| `NEW_DOMAIN` | AAAA | `<VPS_IPv6>` | DNS only | Only if VPS has IPv6 |

### CNAME — Email bounce handling (Zoho pattern)

| Name | Type | Content | Proxy status | Notes |
|------|------|---------|--------------|-------|
| `bounce.NEW_DOMAIN` | CNAME | `<zeptomail-cluster>` | DNS only | Match pattern from existing zone |

### MX Records — Email (Zoho pattern from existing zone)

| Name | Type | Content | Priority | Proxy status | Notes |
|------|------|---------|----------|--------------|-------|
| `NEW_DOMAIN` | MX | `mx.zoho.com` | 10 | DNS only | Primary |
| `NEW_DOMAIN` | MX | `mx2.zoho.com` | 20 | DNS only | Secondary |
| `NEW_DOMAIN` | MX | `mx3.zoho.com` | 50 | DNS only | Tertiary |

### TXT Records — SPF and DKIM

| Name | Type | Content | Proxy status | Notes |
|------|------|---------|--------------|-------|
| `NEW_DOMAIN` | TXT | `v=spf1 include:cpaa... -all` | DNS only | Match existing SPF pattern |
| `selector._domainkey.NEW_DOMAIN` | TXT | `"k=rsa; p=MIIBIjANB..."` | DNS only | DKIM key from email provider |

> **Note:** The operator will add these DNS records to the new domain's Cloudflare (or DNS provider) zone. I do not add/modify DNS myself — I only specify what is needed.


---

## Part B: Domain-Dependent Settings Inventory

All settings that contain or reference the current domain and must be updated for `NEW_DOMAIN`:

| Setting | File | Current Value | New Value | Notes |
|---------|------|---------------|-----------|-------|
| `NEXTAUTH_URL` | `.env` | `https://mainstreetmint.click` | `https://NEW_DOMAIN` | NextAuth callback base URL |
| `RESEND_FROM` | `.env` | `MainStreet Shield <noreply@mainstreetmint.click>` | `MainStreet Shield <noreply@NEW_DOMAIN>` | Sender email domain |
| `NEXTAUTH_URL` | `.env.example` | `https://mainstreetmint.click` | `https://NEW_DOMAIN` | Template |
| `RESEND_FROM` | `.env.example` | `MainStreet Shield <noreply@mainstreetmint.click>` | `MainStreet Shield <noreply@NEW_DOMAIN>` | Template |
| OAuth redirect URLs | Cline/SpaceWorker integrations | `https://mainstreetmint.click/...` | `https://NEW_DOMAIN/...` | Provider callback config |
| Webhook URLs | Any webhook integrations | `https://mainstreetmint.click/...` | `https://NEW_DOMAIN/...` | Provider callback config |
| CORS origin allowlists | Middleware/app config | `mainstreetmint.click` | `NEW_DOMAIN` | If CORS configured |
| Cookie domain | Session/auth cookies | `.mainstreetmint.click` | `.NEW_DOMAIN` | If cookie domain set |
| Referral links | Frontend components | `https://mainstreetmint.click/r/...` | `https://NEW_DOMAIN/r/...` | Frontend agent updates |
| Invite links | Frontend components | `https://mainstreetmint.click/signup?ref=...` | `https://NEW_DOMAIN/signup?ref=...` | Frontend agent updates |

> **I do not modify `.env` or any production configuration.** I document what needs to change. Operator supplies values and authorizes deployment.


---

## Part C: Frontend Sync Plan

### Current Frontend State (per STEPS-MSS-UI-UX-REDESIGN.md)

| Stop | Status | Description |
|------|--------|-------------|
| Stop 1 | Complete | Audit + IA + backend capability map |
| Stop 2 | Complete | Design system + theme foundation |
| Stop 3 | Complete | App shell + sidebar + navigation |
| Stop 4 | Complete | Landing page |
| Stop 5 | Complete | Overview + Assets + Assessments |
| Stop 6 | Complete | Findings + Evidence |
| Stop 7 | Complete | Workflows + Reports |
| Stop 8 | Complete | AI Agent + Integrations + Administration + Lab Console |
| Stop 9 | Complete | Chat trust boundary + Cline account switching |
| Stop 10 | Complete | Chat layout + scrolling + session UX |
| Stop 11 | Complete | Attachments (defect C) |
| Stop 12 | Complete | Context usage + compaction (defect D) |
| Stop 13 | In Progress | Chat visual redesign + responsive + a11y + QA |
| Stop 14 | Pending | Final verification, screenshots, reports, senior handoff |

### Coordination Points

| Item | Backend Agent Action | Frontend Agent Action | Dependency |
|------|---------------------|----------------------|------------|
| Integration contract | Updated in `task/PARALLEL_INTEGRATION_CONTRACT.md` | Read and implement against | Done |
| Handoff notification | `task/FRONTEND_BACKEND_HANDOFF.md` delivered | Acknowledge receipt | Done |
| New domain URLs | Document in deployment plan | Update frontend hardcoded `mainstreetmint.click` links to `NEW_DOMAIN` | After operator supplies domain |
| Excel report download | Backend endpoint `/api/mss/reports/[id]/export` | Add download button/link in reports UI | After backend implements |
| Agent action results | Backend returns structured results | Display in chat/UI | After backend implements |
| Monitoring/Defence unavailable states | Backend returns `unavailable` status | Show honest "not available" UI | After backend implements |

### Files Frontend Agent May Modify (per existing handoff)
- `app/layout.tsx`, `app/page.tsx`, `app/dashboard/**`, `app/shield/**`, `app/globals.css`
- Components, themes, sidebar, navigation, chat layout

### Files Frontend Agent Must NOT Modify (Phase 5G protected)
- All `app/api/mss/` routes, `lib/assessment/*`, `framework/`, `lib/assessment/synthetic/`, Phase 5G tests


---

## Part D: Backend Work for This Task (A-1 through E)

### A. MSS Agent Website-Wide Action Layer

New file: `lib/assessment/agent-actions.ts` — controlled action registry

| Action | Permission | Tier | Human Approval | Description |
|--------|------------|------|---------------|-------------|
| `dashboard.summary` | any | 1+ | No | Read dashboard summary |
| `assets.list` | any | 1+ | No | List company assets |
| `assets.get` | any | 1+ | No | Get asset detail |
| `assessment.plans.list` | any | 1+ | No | List assessment plans |
| `assessment.plans.create` | any | 1+ | Yes | Create proposed plan |
| `assessment.plans.approve-request` | any | 1+ | Yes | Request plan approval |
| `findings.list` | any | 1+ | No | List findings |
| `findings.get` | any | 1+ | No | Get finding detail |
| `evidence.retrieve` | any | 1+ | No | Get evidence/provenance |
| `workflows.list` | any | 1+ | No | List workflows |
| `workflows.create` | any | 1+ | No | Create draft workflow |
| `reports.generate` | any | 1+ | No | Generate report |
| `reports.export.xlsx` | any | 1+ | No | Export to Excel |
| `monitoring.status` | any | 1+ | No | Monitoring status (unavailable) |
| `defence.status` | any | 1+ | No | Defence status (unavailable) |

All actions validate: user identity, company isolation, role, tier, record ownership. Consequential actions require human approval. All actions auditable via `InfraActionLog`.

### B. Excel Report Generation (.xlsx)

New file: `lib/reports/excel-export.ts`  
New route: `app/api/mss/reports/[id]/export/route.ts`

- Uses `xlsx` library (if not present, add to package.json — operator approval needed for new dep)
- Worksheets: Assessment Metadata, Assets, Findings, Evidence References
- Columns: readable headings, date formats, appropriate widths
- Synthetic data labeled: `SYNTHETIC — NOT A LIVE VULNERABILITY REPORT`
- Company-level + user-level access restrictions
- No credentials/secrets in export
- Validates report ID and ownership before export
- Returns downloadable `.xlsx` file

### C. Monitoring and Defence Foundations

New file: `lib/monitoring/capabilities.ts`  
New file: `lib/defence/capabilities.ts`

All capabilities return explicit `unavailable` / `not implemented` status where no implementation exists. No full monitoring/defence engine built.

### D. Frontend Integration Contract Update

Extend `task/PARALLEL_INTEGRATION_CONTRACT.md` with:
- Agent action names, descriptions, permissions, tier
- Request/response schemas for new routes
- Excel export behavior
- Monitoring/Defence API availability
- Audit/provenance behavior

### E. New-Domain Deployment Preparation

**DNS requirements for operator:**
1. Add A record: `NEW_DOMAIN` → `207.244.224.57`
2. Add A record: `www.NEW_DOMAIN` → `207.244.224.57`
3. Add MX records for email (if using Zoho)
4. Add TXT records for SPF/DKIM (if using email)
5. Verify DNS propagation before deployment

**External provider settings to update:**
- NextAuth callback URLs (if using OAuth providers)
- Resend email sender domain verification
- Cline OAuth redirect URLs (if applicable)
- Any webhook endpoint URLs

**Rollback plan:**
1. Keep old domain DNS records intact (do not delete)

---

## Part E: Testing and Completion Criteria

| Test | Status |
|------|--------|
| Agent actions permission enforcement | To be implemented |
| Cross-company/cross-user access prevention | To be implemented |
| Human approval requirements | Existing (Phase 5G-2A.2) |
| Unsupported action handling | To be implemented |
| Action audit/provenance | Existing (`InfraActionLog`) |
| Excel export correctness | To be implemented |
| Excel export access restrictions | To be implemented |
| Synthetic vs real report labeling | Existing (syntheticLabel) |
| Monitoring/Defence unavailable states | To be implemented |
| Scope enforcement protections | Existing (Phase 5G-2A) |
| Emergency stop protections | Existing (kill-switch) |

**No live third-party security testing, external scanning, or unapproved assessment execution.**

---

## Part F: Strict Boundaries

| Boundary | Status |
|----------|--------|
| No Bumble/Badoo live testing | ✅ |
| No external scanning | ✅ |
| No live vulnerability discovery | ✅ |
| No real account testing | ✅ |
| No unapproved assessment execution | ✅ |
| No program scope changes | ✅ |
| No database migrations without approval | ✅ |
| No deploy/restart without operator direction | ✅ |
| No frontend file modifications | ✅ |

---

## Part G: Immediate Next Steps (Pending Approval)

1. **Operator supplies actual `NEW_DOMAIN`** — replaces placeholder throughout plan
2. **Operator adds DNS records** to new domain's zone
3. **Operator confirms DNS propagation**
4. **Backend implements** Agent action layer, Excel export, Monitoring/Defence capabilities
5. **Frontend agent implements** UI for new capabilities + domain URL updates
6. **Backend + frontend integration tests** pass
7. **Operator authorizes coordinated deployment**
8. **Deploy** to VPS with new domain config
9. **Verify** HTTPS, auth, routes, APIs, database, critical workflows
10. **Report** deployment outcome

**AWAITING OPERATOR APPROVAL before any implementation begins.**

2. VPS service continues running on old domain
3. New `.env` with `NEXTAUTH_URL=https://NEW_DOMAIN` prepared but not activated until operator authorization
4. If deployment fails, revert `.env` and restart service on old domain
