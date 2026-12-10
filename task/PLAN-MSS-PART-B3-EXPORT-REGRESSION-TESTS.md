# Part B3 — Export Regression Tests Plan

**Objective:** Write regression tests for the XLSX export endpoint (`GET /api/mss/agent/report-documents/[id]/export?format=xlsx`) and the `exportReportDocumentToXlsx` service function. Verify: successful download, empty report, missing report, unauthorized access, network failure, synthetic labelling.

**Files to create:**
- `tests/phase-b3-export-regression.test.ts` — Regression tests for XLSX export

**Dependencies:**
- `lib/reports/excel-export.ts` — `exportReportDocumentToXlsx` service function (created Part B2)
- `app/api/mss/agent/report-documents/[id]/export/route.ts` — Route handler (fixed Part A6)
- `lib/auth.ts` — `getSession`, `requirePasswordUser`
- `lib/db.ts` — Prisma client
- `xlsx` — SheetJS library

**Test cases:**
1. `exportReportDocumentToXlsx` returns valid XLSX buffer with correct mimeType and fileName
2. XLSX workbook contains "Report" sheet with metadata and content
3. XLSX workbook contains "Assets" sheet when assets exist
4. Route returns 401 when unauthenticated
5. Route returns 403 when no password set
6. Route returns 403 when company-scoped access denied
7. Route returns 404 when report document not found
8. Route returns 200 with binary XLSX buffer when authorized

**Acceptance criteria:**
- [ ] Test file created covering all export scenarios
- [ ] All tests pass (0 failures)
- [ ] `npx tsc --noEmit` passes clean (no new type errors)
- [ ] STOP after completion and await operator authorization for Part B4

**Blockers:** None anticipated — export service and route are already implemented.

**Next Part:** Part B4 — Export frontend handoff.