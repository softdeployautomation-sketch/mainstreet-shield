import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { getSession, requirePasswordUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { EvidenceTable, type EvidenceTableRow } from "@/components/evidence-table";

export const metadata: Metadata = {
  title: "Evidence — MainStreet Shield",
};

export const dynamic = "force-dynamic";

function hasEvidence(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value === "string") return value.trim().length > 0;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === "object") {
    return Object.keys(value as Record<string, unknown>).length > 0;
  }
  return true;
}

function summarizeEvidence(value: unknown): string {
  if (typeof value === "string") return value.trim().slice(0, 140);
  if (Array.isArray(value)) {
    return value.length === 0 ? "—" : `${value.length} item${value.length === 1 ? "" : "s"}`;
  }
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record);
    if (keys.length === 0) return "—";
    const preferred = [
      "output",
      "detail",
      "evidence",
      "result",
      "raw",
      "message",
      "status",
      "title",
      "vulnerability",
      "port",
      "os",
    ];
    for (const key of preferred) {
      const candidate = record[key];
      if (typeof candidate === "string" && candidate.trim()) {
        return `${key}: ${candidate.trim().slice(0, 140)}`;
      }
    }
    return keys.slice(0, 5).join(", ");
  }
  return String(value).slice(0, 140);
}

export default async function EvidencePage() {
  const session = await getSession();
  if (!session) redirect("/login");

  const pw = await requirePasswordUser(session);
  if (!pw.user) redirect("/login");
  if (pw.needPassword) redirect("/settings?need-password=1");

  const user = await db.user.findUnique({
    where: { id: session.userId },
    select: { id: true, email: true, tier: true, role: true },
  });

  if (!user) redirect("/login");

  const company = await db.company.findUnique({
    where: { userId: session.userId },
    select: { id: true },
  });

  const rows: EvidenceTableRow[] = [];

  if (company) {
    const findings = await db.agentFinding.findMany({
      where: { companyId: company.id },
      include: { asset: { select: { target: true } } },
      orderBy: { createdAt: "desc" },
    });

    for (const finding of findings) {
      if (!hasEvidence(finding.evidence)) continue;
      rows.push({
        id: finding.id,
        title: finding.title,
        accessType: finding.accessType,
        evidenceSummary: summarizeEvidence(finding.evidence),
        createdAt: finding.createdAt.toISOString(),
        assetTarget: finding.asset?.target ?? finding.target ?? null,
        url: `/dashboard/findings/${finding.id}`,
      });
    }
  }

  return (
    <section className="py-8">
      <div className="mb-8">
        <h1 className="text-3xl font-display font-bold tracking-tight">Evidence</h1>
        <p className="text-sm text-fg-muted mt-1">
          Proof attached to findings. Each item comes from AgentFinding.evidence,
          the real evidence store. Reports are listed separately under Reports.
        </p>
      </div>

      {company ? null : (
        <div className="rounded-xl border border-dashed border-border bg-bg-elevated p-8 text-center">
          <p className="text-sm text-fg-muted">No company profile found.</p>
          <p className="text-xs text-fg-muted mt-1">Create a company to view evidence.</p>
        </div>
      )}

      {company && (
        <div className="rounded-xl border border-border bg-bg-elevated p-6">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-lg font-display font-bold">Evidence Items</h2>
            <span className="text-xs font-mono text-fg-muted uppercase tracking-wider">
              {rows.length}
            </span>
          </div>

          {rows.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-8 text-center">
              <p className="text-sm text-fg-muted">No evidence items yet.</p>
              <p className="text-xs text-fg-muted mt-1">
                Evidence appears here when findings are recorded with actual proof.
              </p>
            </div>
          ) : (
            <EvidenceTable rows={rows} />
          )}
        </div>
      )}
    </section>
  );
}
