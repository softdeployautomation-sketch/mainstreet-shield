import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { getSession, requirePasswordUser } from "@/lib/auth";
import { db } from "@/lib/db";

export const metadata: Metadata = {
  title: "Evidence — MainStreet Shield",
};

export const dynamic = "force-dynamic";

interface EvidenceItem {
  id: string;
  source: "finding" | "report";
  title: string;
  description: string;
  createdAt: Date;
  assetTarget?: string;
  url: string;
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

  const items: EvidenceItem[] = [];

  if (company) {
    const findingsWithEvidence = await db.agentFinding.findMany({
      where: { companyId: company.id },
      orderBy: { createdAt: "desc" },
    });

    for (const f of findingsWithEvidence) {
      if (f.evidence === null || f.evidence === undefined) continue;
      items.push({
        id: `finding-${f.id}`,
        source: "finding",
        title: f.title,
        description: `Evidence attached to finding "${f.title}" (${f.accessType})`,
        createdAt: f.createdAt,
        assetTarget: undefined,
        url: `/dashboard/findings/${f.id}`,
      });
    }

    const reportDocs = await db.reportDocument.findMany({
      where: {
        group: { companyId: company.id },
      },
      include: {
        group: { select: { id: true, name: true } },
      },
      orderBy: { updatedAt: "desc" },
    });

    for (const d of reportDocs) {
      items.push({
        id: `report-${d.id}`,
        source: "report",
        title: d.title,
        description: `Scan report v${d.version} for group "${d.group.name}"`,
        createdAt: d.updatedAt,
        url: `/dashboard/reports/${d.id}`,
      });
    }
  }

  items.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

  return (
    <section className="py-8">
      <div className="mb-8">
        <h1 className="text-3xl font-display font-bold tracking-tight">Evidence</h1>
        <p className="text-sm text-fg-muted mt-1">
          Read-only provenance. Evidence comes from AgentFinding.evidence
          (agent-collected proof) and ReportDocument (scan reports). No separate
          Evidence model exists — these are the real provenance sources.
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
            <h2 className="text-lg font-display font-bold">Provenance Items</h2>
            <span className="text-xs font-mono text-fg-muted uppercase tracking-wider">
              {items.length}
            </span>
          </div>

          {items.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-8 text-center">
              <p className="text-sm text-fg-muted">No evidence items yet.</p>
              <p className="text-xs text-fg-muted mt-1">
                Evidence appears when findings are recorded with proof or when
                scan reports are generated.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-[600px] w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-bg/50">
                  <th className="px-4 py-3 text-left text-xs font-mono font-bold text-fg-muted">Title</th>
                  <th className="px-4 py-3 text-left text-xs font-mono font-bold text-fg-muted">Source</th>
                  <th className="px-4 py-3 text-left text-xs font-mono font-bold text-fg-muted">Asset</th>
                  <th className="px-4 py-3 text-left text-xs font-mono font-bold text-fg-muted">Date</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id} className="border-b border-border/50 hover:bg-border/50 transition-colors cursor-pointer group">
                    <td className="px-4 py-3 font-mono text-fg">
                      <Link
                        href={item.url}
                        className="hover:text-brand-600 dark:hover:text-brand-400"
                      >
                        {item.title}
                      </Link>
                    </td>
                    <td className="px-4 py-3 font-mono text-fg-muted">
                      <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-mono border ${
                        item.source === "finding"
                          ? "bg-severity-critical/10 text-severity-critical dark:text-severity-critical border-severity-critical/30"
                          : "bg-brand-500/10 text-brand-400 dark:text-brand-300 border-brand-500/30"
                      }`}>
                        {item.source === "finding" ? "Finding" : "Report"}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-fg-muted">
                      {item.assetTarget || "—"}
                    </td>
                    <td className="px-4 py-3 font-mono text-fg-muted">
                      {new Date(item.createdAt).toLocaleDateString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
}