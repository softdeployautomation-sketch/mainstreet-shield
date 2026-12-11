import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { getSession, requirePasswordUser } from "@/lib/auth";
import { db } from "@/lib/db";

export const metadata: Metadata = {
  title: "Findings — MainStreet Shield",
};

export const dynamic = "force-dynamic";

const statusColors: Record<string, string> = {
  open: "bg-severity-critical/10 text-severity-critical dark:text-severity-critical border-severity-critical/30",
  reviewed: "bg-brand-500/10 text-brand-400 dark:text-brand-300 border-brand-500/30",
  closed: "bg-bg-subtle text-fg-muted dark:bg-bg-subtle dark:text-fg-subtle border-border/50",
  active: "bg-severity-high/10 text-severity-high dark:text-severity-high border-severity-high/30",
};

const accessTypeColors: Record<string, string> = {
  ssh: "bg-blue-500/10 text-blue-400 dark:text-blue-400 border-blue-500/30",
  http: "bg-purple-500/10 text-purple-400 dark:text-purple-400 border-purple-500/30",
  database: "bg-orange-500/10 text-orange-400 dark:text-orange-400 border-orange-500/30",
  command: "bg-amber-500/10 text-amber-400 dark:text-amber-400 border-amber-500/30",
  other: "bg-bg-subtle text-fg-muted dark:bg-bg-subtle dark:text-fg-subtle border-border/50",
};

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
        include: {
          asset: { select: { id: true, name: true, target: true } },
          workflow: { select: { id: true, name: true } },
          step: { select: { id: true, name: true } },
          user: { select: { id: true, name: true, email: true } },
        },
        orderBy: { createdAt: "desc" },
      })
    : [];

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
              {findings.length}
            </span>
          </div>

          {findings.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-8 text-center">
              <p className="text-sm text-fg-muted">No findings yet.</p>
              <p className="text-xs text-fg-muted mt-1">
                Findings appear here when the MSS Agent records an attack result.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-[600px] w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-bg/50">
                    <th className="px-4 py-3 text-left text-xs font-mono font-bold text-fg-muted">Title</th>
                    <th className="px-4 py-3 text-left text-xs font-mono font-bold text-fg-muted">Access Type</th>
                    <th className="px-4 py-3 text-left text-xs font-mono font-bold text-fg-muted">Severity</th>
                    <th className="px-4 py-3 text-left text-xs font-mono font-bold text-fg-muted">Status</th>
                    <th className="px-4 py-3 text-left text-xs font-mono font-bold text-fg-muted">Target</th>
                    <th className="px-4 py-3 text-left text-xs font-mono font-bold text-fg-muted">Date</th>
                  </tr>
                </thead>
                <tbody>
                  {findings.map((f) => (
                    <tr key={f.id} className="border-b border-border/50 hover:bg-border/50 transition-colors cursor-pointer group">
                      <td className="px-4 py-3 font-mono text-fg truncate">
                        <Link
                          href={`/dashboard/findings/${f.id}`}
                          className="hover:text-brand-600 dark:hover:text-brand-400 block"
                        >
                          {f.title}
                        </Link>
                      </td>
                      <td className="px-4 py-3 font-mono text-fg-muted">
                        <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-mono border ${accessTypeColors[f.accessType] || accessTypeColors.other}`}>
                          {f.accessType}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center rounded-full px-2 py-0.5 text-xs font-mono border border-border/50 bg-bg-subtle text-fg-muted dark:bg-bg-subtle dark:text-fg-subtle">
                          Unclassified
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-mono border ${statusColors[f.status] || statusColors.open}`}>
                          {f.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-fg-muted truncate">{f.target}</td>
                      <td className="px-4 py-3 font-mono text-fg-muted whitespace-nowrap">
                        {new Date(f.createdAt).toLocaleDateString()}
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