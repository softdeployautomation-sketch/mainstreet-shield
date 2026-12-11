import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { getSession, requirePasswordUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { FindingsTable, type FindingTableRow } from "@/components/findings-table";

export const metadata: Metadata = {
  title: "Findings — MainStreet Shield",
};

export const dynamic = "force-dynamic";

export default async function FindingsPage() {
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

  const findings = company
    ? await db.agentFinding.findMany({
        where: { companyId: company.id },
        orderBy: { createdAt: "desc" },
      })
    : [];

  const rows: FindingTableRow[] = findings.map((finding) => ({
    id: finding.id,
    title: finding.title,
    accessType: finding.accessType,
    status: finding.status,
    target: finding.target,
    createdAt: finding.createdAt.toISOString(),
  }));

  return (
    <section className="py-8">
      <div className="mb-8">
        <h1 className="text-3xl font-display font-bold tracking-tight">Findings</h1>
        <p className="text-sm text-fg-muted mt-1">
          Evidence store for every attack the MSS Agent performs. Findings are
          human-gated: agent creates with status "open", human reviews and sets
          "reviewed"/"closed".
        </p>
      </div>

      {company ? null : (
        <div className="rounded-xl border border-dashed border-border bg-bg-elevated p-8 text-center">
          <p className="text-sm text-fg-muted">No company profile found.</p>
          <p className="text-xs text-fg-muted mt-1">Create a company to view findings.</p>
        </div>
      )}

      {company && (
        <div className="rounded-xl border border-border bg-bg-elevated p-6">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-lg font-display font-bold">All Findings</h2>
            <span className="text-xs font-mono text-fg-muted uppercase tracking-wider">
              {rows.length}
            </span>
          </div>

          {rows.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-8 text-center">
              <p className="text-sm text-fg-muted">No findings yet.</p>
              <p className="text-xs text-fg-muted mt-1">
                Findings appear here when the MSS Agent records an attack result.
              </p>
            </div>
          ) : (
            <FindingsTable rows={rows} />
          )}
        </div>
      )}
    </section>
  );
}