// ---------------------------------------------------------------------------
// XLSX Report Export Service (Phase B — Part B2)
// Generates XLSX workbooks from report documents for frontend download.
// Follows existing patterns: company-scoped, no Prisma schema changes,
// thin orchestration over existing Prisma models.
// ---------------------------------------------------------------------------

import { db } from "@/lib/db";
import * as XLSX from "xlsx";

export interface ExportReportDocumentInput {
  documentId: string;
}

export interface ExportReportDocumentOutput {
  buffer: Buffer;
  fileName: string;
  mimeType: string;
}

export async function exportReportDocumentToXlsx(
  input: ExportReportDocumentInput,
  _db?: typeof import("@/lib/db").db
): Promise<ExportReportDocumentOutput> {
  const database = _db ?? db;
  // 1. Fetch the report document with its group (company-scoped)
  const document = await database.reportDocument.findUnique({
    where: { id: input.documentId },
    include: {
      group: {
        include: {
          assets: true,
        },
      },
    },
  });

  if (!document) {
    throw new Error("report document not found");
  }

  // 2. Build XLSX workbook
  const workbook = XLSX.utils.book_new();

  // Sheet 1: Report metadata + content
  const metadataSheet = XLSX.utils.aoa_to_sheet([
    ["Report Document Export"],
    ["ID", document.id],
    ["Title", document.title],
    ["Group", document.group.name],
    ["Group ID", document.groupId],
    ["Version", document.version],
    ["Created At", document.createdAt.toISOString()],
    ["Updated At", document.updatedAt.toISOString()],
    [],
    ["Content"],
    [document.content],
  ]);
  XLSX.utils.book_append_sheet(workbook, metadataSheet, "Report");

  // Sheet 2: Assets in the group (if any)
  if (document.group.assets && document.group.assets.length > 0) {
    const assetsSheet = XLSX.utils.json_to_sheet(
      document.group.assets.map((a) => ({
        "Asset ID": a.id,
        Name: a.name,
        Type: a.type,
        Target: a.target,
        "In Scope": a.inScope,
        Priority: a.priority,
        Details: a.details ?? "",
        Notes: a.notes ?? "",
        "Group ID": a.groupId ?? "",
        "Created At": a.createdAt.toISOString(),
      }))
    );
    XLSX.utils.book_append_sheet(workbook, assetsSheet, "Assets");
  }

  // 3. Generate buffer
  const xlsxBuffer = XLSX.write(workbook, {
    type: "buffer",
    bookType: "xlsx",
  });

  const safeTitle = document.title.replace(/[^a-z0-9]/gi, "_").toLowerCase();
  const fileName = `${safeTitle}_${document.id}.xlsx`;

  return {
    buffer: xlsxBuffer,
    fileName,
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  };
}