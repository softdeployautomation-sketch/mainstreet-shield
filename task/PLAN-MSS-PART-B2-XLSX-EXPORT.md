# Mainstreet Shield — Part B2 Plan: XLSX Export Implementation (Backend)

**Phase:** Phase B — Excel Report Generation  
**Part:** B2 — XLSX export implementation (backend endpoint)  
**Repo:** `/Users/mikeolab/mainstreet-shield`  
**Target files:** 
- `package.json` — add `xlsx` dependency
- `lib/reports/excel-export.ts` — CREATE (service layer)
- `app/api/mss/agent/report-documents/[id]/export/route.ts` — CREATE (API route)
**Status:** PLANNED  
**Date:** 2026-09-12

---

## Objective

Implement the XLSX export endpoint confirmed by the frontend agent:
`GET /api/mss/agent/report-documents/${id}/export?format=xlsx`

This enables the frontend to add Export to Excel buttons to the reports list page and report detail page (following the existing CSV/DOC pattern).

---

## Contract (confirmed by frontend agent)

| Item | Specification |
|------|--------------|
| **Endpoint** | `GET /api/mss/agent/report-documents/${id}/export?format=xlsx` |
| **Auth** | `getSession()` + `requirePasswordUser(session)` (same as CSV/DOC) |
| **Response** | Binary buffer, `Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`, `Content-Disposition: attachment; filename=...xlsx` |
| **Company scoping** | Non-admin: user's company; Admin: optional `companyId` override |
| **Library** | `xlsx` (SheetJS) for backend; frontend needs nothing new |
| **Report types** | Assessment plans, Workflows/WorkflowRuns, Synthetic results, Asset inventory |
| **Prisma changes** | None — uses existing models |

---

## Files to modify/create

1. `package.json` — Add `xlsx` dependency
2. `lib/reports/excel-export.ts` — CREATE: `exportReportDocumentToXlsx(documentId, companyId?, options?)` service function
3. `app/api/mss/agent/report-documents/[id]/export/route.ts` — CREATE: API route handler

No modifications to existing `lib/assessment/*.ts` Phase 5G files. No Prisma schema changes.

---

## Dependencies (verified in code)

- `lib/db.ts` — Prisma client (`db.reportDocument`, `db.companyAssetGroup`, `db.company`)
- `lib/auth.ts` — `getSession`, `requirePasswordUser`
- `app/api/mss/agent/report-documents/route.ts` — Existing report-documents route (auth pattern reference)
- `task/PARALLEL_INTEGRATION_CONTRACT.md` — Data models (AssessmentPlan, Workflow, WorkflowRun, SyntheticExecutionResult)

---

## Risks

| Risk | Mitigation |
|------|------------|
| `xlsx` library not installed | Add to `package.json`, run `npm install` |
| Circular dependencies | `excel-export.ts` imports only `db` and `xlsx`; no circular risk |
| Modifying protected Phase 5G files | Only creating new files under `lib/reports/` and `app/api/mss/agent/report-documents/[id]/export/` |
| Large report documents | XLSX generation is synchronous; keep it simple for now |

---

## Acceptance Criteria

- [ ] `package.json` includes `xlsx` dependency
- [ ] `lib/reports/excel-export.ts` created with `exportReportDocumentToXlsx` function
- [ ] `app/api/mss/agent/report-documents/[id]/export/route.ts` created with `GET` handler
- [ ] Route requires session + password user (401/403 on failure)
- [ ] Route returns binary XLSX buffer with correct Content-Type and Content-Disposition headers
- [ ] Company-scoped access enforced (non-admin cannot access other companies' documents)
- [ ] 404 if report document not found
- [ ] `npx tsc --noEmit` passes clean — zero errors
- [ ] STOP after completion and await operator authorization for Part B3

---

## Detailed Design

### Service: `lib/reports/excel-export.ts`

```typescript
import { db } from "@/lib/db";
import XLSX from "xlsx";

export interface ExportReportDocumentInput {
  documentId: string;
  companyId?: string; // admin override
}

export interface ExportReportDocumentOutput {
  buffer: Buffer;
  fileName: string;
  mimeType: string;
}

export async function exportReportDocumentToXlsx(
  input: ExportReportDocumentInput
): Promise<ExportReportDocumentOutput> {
  // 1. Fetch the report document (company-scoped)
  // 2. Fetch related data (assessment plan, workflow runs, synthetic results, etc.)
  // 3. Build XLSX workbook with SheetJS
  // 4. Return buffer + filename + mime type
}
```

### Route: `app/api/mss/agent/report-documents/[id]/export/route.ts`

```typescript
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSession, requirePasswordUser } from "@/lib/auth";
import { exportReportDocumentToXlsx } from "@/lib/reports/excel-export";

export async function GET(
  req: Request,
  { params }: { params: { id: string } }
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });

  const pw = await requirePasswordUser(session);
  if (!pw.user || pw.needPassword) return NextResponse.json({ error: "password required" }, { status: 403 });

  const { searchParams } = new URL(req.url);
  const format = searchParams.get("format");
  if (format !== "xlsx") return NextResponse.json({ error: "unsupported_format" }, { status: 400 });

  const { buffer, fileName, mimeType } = await exportReportDocumentToXlsx({
    documentId: params.id,
    companyId: pw.user.role === "admin" ? undefined : undefined, // company-scoped
  });

  return new NextResponse(buffer, {
    headers: {
      "Content-Type": mimeType,
      "Content-Disposition": `attachment; filename="${fileName}"`,
    },
  });
}

export const dynamic = "force-dynamic";
```

---

## Actual Results (to be filled in after implementation)

---

## Blockers (to be filled in after implementation)

---

## Next Part

Part B3 — Export regression tests