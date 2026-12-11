import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { getSession, requirePasswordUser } from "@/lib/auth";
import { db } from "@/lib/db";

export const metadata: Metadata = {
  title: "Assessments — MainStreet Shield",
};

export const dynamic = "force-dynamic";

const statusColors: Record<string, string> = {
  proposed: "bg-brand-500/10 text-brand-400 dark:text-brand-300 border-brand-500/30",
  approved: "bg-severity-low/10 text-severity-low dark:text-severity-low border-severity-low/30",
  rejected: "bg-severity-critical/10 text-severity-critical dark:text-severity-critical border-severity-critical/30",
  executed: "bg-brand-500/10 text-brand-600 dark:text-brand-400 border-brand-500/30",
  revoked: "bg-bg-subtle text-fg-muted dark:bg-bg-subtle dark:text-fg-subtle border-border/50",
};

export default async function AssessmentsPage() {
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

  if (!company) {
    return (
      <section className="py-8">
        <div className="mb-8">
          <h1 className="text-3xl font-display font-bold tracking-tight">Assessments</h1>
          <p className="text-sm text-fg-muted mt-1">
            Security program assessments tied to approved scope.
          </p>
        </div>
        <div className="rounded-xl border border-dashed border-border bg-bg-elevated p-8 text-center">
          <p className="text-sm text-fg-muted">No company profile found.</p>
          <p className="text-xs text-fg-muted mt-1">
            Create a company to view assessments.
          </p>
        </div>
      </section>
    );
  }

  const assessments = await db.programAssessment.findMany({
    where: { program: { companyId: company.id } },
    include: {
      program: {
        select: { id: true, name: true, source: true, status: true },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return (
    <section className="py-8">
      <div className="mb-8">
        <h1 className="text-3xl font-display font-bold tracking-tight">Assessments</h1>
        <p className="text-sm text-fg-muted mt-1">
          Assessment runs tied to security programs. Read-only provenance —
          assessments are created through the approval workflow.
        </p>
      </div>

      <div className="rounded-xl border border-border bg-bg-elevated p-6">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-lg font-display font-bold">Assessment Runs</h2>
          <span className="text-xs font-mono text-fg-muted uppercase tracking-wider">
            {assessments.length}
          </span>
        </div>

        {assessments.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border p-8 text-center">
            <p className="text-sm text-fg-muted">No assessments yet.</p>
            <p className="text-xs text-fg-muted mt-1">
              Assessments appear here when an assessment plan is approved
              through the workflow approval process.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-[600px] w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-bg/50">
                  <th className="px-4 py-3 text-left text-xs font-mono font-bold text-fg-muted">Program</th>
                  <th className="px-4 py-3 text-left text-xs font-mono font-bold text-fg-muted">Source</th>
                  <th className="px-4 py-3 text-left text-xs font-mono font-bold text-fg-muted">Status</th>
                  <th className="px-4 py-3 text-left text-xs font-mono font-bold text-fg-muted">Created</th>
                </tr>
              </thead>
              <tbody>
                {assessments.map((a) => (
                  <tr key={a.id} className="border-b border-border/50">
                    <td className="px-4 py-3 font-mono text-fg truncate">{a.program.name}</td>
                    <td className="px-4 py-3 font-mono text-fg-muted truncate">{a.program.source}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-mono border ${statusColors[a.status] || statusColors.proposed}`}>
                        {a.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-fg-muted whitespace-nowrap">
                      {new Date(a.createdAt).toLocaleDateString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="mt-8 rounded-xl border border-border bg-bg-elevated p-6">
        <h2 className="text-lg font-display font-bold mb-4">About Assessments</h2>
        <p className="text-sm text-fg-muted mb-4">
          Assessments are created when an assessment plan (workflow) is approved
          through the approval flow. Each assessment links to a security program
          and tracks its approval status: proposed → approved → executed →
          revoked.
        </p>
        <p className="text-xs text-fg-muted">
          AgentFinding has no severity field — findings are shown with their
          natural status (open / reviewed / closed / active) without invented
          severity labels.
        </p>
      </div>
    </section>
  );
}