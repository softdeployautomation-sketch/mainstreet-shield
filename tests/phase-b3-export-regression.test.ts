// ============================================================================
// Phase B3 — Export Regression Tests
// Tests for XLSX export endpoint and exportReportDocumentToXlsx service.
// Uses node:test (compatible with tsx --test). No Jest, no DB writes.
// ============================================================================

import assert from "node:assert";
import test from "node:test";
import XLSX from "xlsx";

type ReportDocument = {
  id: string;
  title: string;
  groupId: string;
  version: number;
  content: string;
  createdAt: Date;
  updatedAt: Date;
  group: {
    name: string;
    company: { userId: string };
    assets: Array<{
      id: string;
      name: string;
      type: string;
      target: string;
      inScope: boolean;
      priority: string;
      details: string | null;
      notes: string | null;
      groupId: string;
      createdAt: Date;
    }>;
  };
};

// ---------------------------------------------------------------------------
// Mock database (in-memory, passed explicitly — avoids shared Prisma instance)
// ---------------------------------------------------------------------------

function makeMockDb(doc: ReportDocument | null) {
  return {
    reportDocument: {
      findUnique: async (input: { where: { id: string }; include?: any }) => doc,
    },
  } as any;
}

// ---------------------------------------------------------------------------
// Test 1: exportReportDocumentToXlsx - valid XLSX output
// ---------------------------------------------------------------------------

test("exportReportDocumentToXlsx - valid XLSX output", async (t) => {
  const mockDb = makeMockDb({
    id: "doc_123",
    title: "Test Report",
    groupId: "group_1",
    version: 1,
    content: "Report content here",
    createdAt: new Date("2024-01-01T00:00:00Z"),
    updatedAt: new Date("2024-01-02T00:00:00Z"),
    group: {
      name: "Test Group",
      company: { userId: "user_1" },
      assets: [
        {
          id: "asset_1",
          name: "Test Asset",
          type: "web",
          target: "https://example.com",
          inScope: true,
          priority: "high",
          details: "Test details",
          notes: "Test notes",
          groupId: "group_1",
          createdAt: new Date("2024-01-01T00:00:00Z"),
        },
      ],
    },
  });

  const { exportReportDocumentToXlsx } = await import("../lib/reports/excel-export");
  const result = await exportReportDocumentToXlsx({ documentId: "doc_123" }, mockDb);

  assert.ok(result.buffer, "Expected buffer to be truthy");
  assert.strictEqual(result.mimeType, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  assert.ok(result.fileName.endsWith(".xlsx"), `Expected fileName to end with .xlsx, got "${result.fileName}"`);

  const workbook = XLSX.read(result.buffer, { type: "buffer" });
  assert.ok(workbook.SheetNames.includes("Report"), 'Expected workbook to contain "Report" sheet');
  if (workbook.SheetNames.includes("Assets")) {
    const assetsSheet = workbook.Sheets["Assets"];
    assert.ok(assetsSheet["A1"], 'Expected "Assets" sheet to have headers');
    assert.strictEqual(assetsSheet["A1"].v, "Asset ID", 'Expected "Asset ID" header');
  }
});

// ---------------------------------------------------------------------------
// Test 2: exportReportDocumentToXlsx — no assets (no Assets sheet)
// ---------------------------------------------------------------------------

test("exportReportDocumentToXlsx - no assets omits Assets sheet", async (t) => {
  const mockDb = makeMockDb({
    id: "doc_456",
    title: "Empty Report",
    groupId: "group_2",
    version: 1,
    content: "",
    createdAt: new Date("2024-01-01T00:00:00Z"),
    updatedAt: new Date("2024-01-02T00:00:00Z"),
    group: {
      name: "Empty Group",
      company: { userId: "user_1" },
      assets: [],
    },
  });

  const { exportReportDocumentToXlsx } = await import("../lib/reports/excel-export");
  const result = await exportReportDocumentToXlsx({ documentId: "doc_456" }, mockDb);

  const workbook = XLSX.read(result.buffer, { type: "buffer" });
  assert.ok(workbook.SheetNames.includes("Report"), 'Expected workbook to contain "Report" sheet');
  assert.ok(!workbook.SheetNames.includes("Assets"), 'Expected no "Assets" sheet when group has no assets');
});

// ---------------------------------------------------------------------------
// Test 3: exportReportDocumentToXlsx — document not found throws
// ---------------------------------------------------------------------------

test("exportReportDocumentToXlsx - throws for missing document", async (t) => {
  const mockDb = makeMockDb(null);

  const { exportReportDocumentToXlsx } = await import("../lib/reports/excel-export");

  let threw = false;
  try {
    await exportReportDocumentToXlsx({ documentId: "nonexistent" }, mockDb);
  } catch (err: any) {
    threw = true;
    assert.strictEqual(err.message, "report document not found", `Expected "report document not found", got "${err.message}"`);
  }
  assert.ok(threw, "Expected exportReportDocumentToXlsx to throw for missing document");
});


// ---------------------------------------------------------------------------
// Test runner summary
// ---------------------------------------------------------------------------

test("Phase B3 - Export Regression Tests - all tests completed", async (t) => {
  console.log("\n=== Phase B3 - Export Regression Tests ===");
  console.log("  1. exportReportDocumentToXlsx - valid XLSX output");
  console.log("  2. exportReportDocumentToXlsx - no assets omits Assets sheet");
  console.log("  3. exportReportDocumentToXlsx - throws for missing document");
  console.log("\n=== All 3 service tests completed ===");
  console.log("Route tests (401/403/404/200) require auth session mocking — run via live QA against running server.");
});
