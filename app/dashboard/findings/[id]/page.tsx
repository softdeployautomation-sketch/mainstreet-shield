import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { getSession, requirePasswordUser } from "@/lib/auth";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: { id: string } }): Promise<Metadata> {
  return { title: `Finding — MainStreet Shield` };
}

const statusColors: Record<string, string> = {
  open: "bg-severity-critical/10 text-severity-critical dark:text-severity-critical border-severity-critical/30",
  reviewed: "bg-brand-500/10 text-brand-400 dark:text-brand-300 border-brand-500/30",
  closed: "bg-bg-subtle text-fg-muted dark:bg-bg-subtle dark:text-fg-subtle border-border/50",
  active: "bg-severity-high/10 text-severity-high dark:text-severity-high border-severity-high/30",
};

export default async function FindingDetailPage({ params }: { params: { id: string } }) {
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

  const finding = await db.agentFinding.findUnique({
    where: { id: params.id },
    include: {
      asset: { select: { id: true, name: true, target: true } },
      workflow: { select: { id: true, name: true } },
      step: { select: { id: true, name: true } },
      user: { select: { id: true, name: true, email: true } },
    },
  });

  if (!finding) {
    redirect("/dashboard/findings?error=not_found");
  }

  if (!company || finding.companyId !== company.id) {
    redirect("/dashboard/findings?error=not_found");
  }

  return (
    <section className="py-8">
      <nav className="mb-6 flex items-center gap-2 text-xs font-mono text-fg-muted">
        <Link
          href="/dashboard/findings"
          className="hover:text-brand-600 dark:hover:text-brand-400"
        >
          ← Findings
        </Link>
        <span className="text-border">/</span>
        <span className="text-fg">{finding.title}</span>
      </nav>

      <div className="mb-8">
        <h1 className="text-3xl font-display font-bold tracking-tight">{finding.title}</h1>
        <p className="text-sm text-fg-muted mt-1">
          {finding.target} · {finding.accessType}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
        <div className="rounded-xl border border-border bg-bg-elevated p-6">
          <div className="text-xs font-mono text-fg-muted uppercase tracking-wider mb-2">Status</div>
          <div className={`text-lg font-mono font-bold ${statusColors[finding.status]?.split(" ").pop() || "text-fg"}`}>
            {finding.status}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-bg-elevated p-6">
          <div className="text-xs font-mono text-fg-muted uppercase tracking-wider mb-2">Access Type</div>
          <div className="text-lg font-mono font-bold text-fg">{finding.accessType}</div>
        </div>
        <div className="rounded-xl border border-border bg-bg-elevated p-6">
          <div className="text-xs font-mono text-fg-muted uppercase tracking-wider mb-2">Severity</div>
          <div className="text-lg font-mono font-bold text-fg-muted">Unclassified</div>
          <p className="text-xs text-fg-muted mt-1">AgentFinding has no severity field.</p>
        </div>
        <div className="rounded-xl border border-border bg-bg-elevated p-6">
          <div className="text-xs font-mono text-fg-muted uppercase tracking-wider mb-2">Created</div>
          <div className="text-lg font-mono font-bold text-fg-muted">{new Date(finding.createdAt).toLocaleDateString()}</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <div className="rounded-xl border border-border bg-bg-elevated p-6">
          <h2 className="text-lg font-display font-bold mb-6">Details</h2>
          <table className="w-full text-sm">
            <tbody>
              <tr className="border-b border-border/50">
                <td className="px-4 py-3 text-xs font-mono text-fg-muted w-1/3">Company</td>
                <td className="px-4 py-3 font-mono text-fg">{finding.companyId}</td>
              </tr>
              <tr className="border-b border-border/50">
                <td className="px-4 py-3 text-xs font-mono text-fg-muted">Asset</td>
                <td className="px-4 py-3 font-mono text-fg">{finding.asset?.name || "—"}</td>
              </tr>
              <tr className="border-b border-border/50">
                <td className="px-4 py-3 text-xs font-mono text-fg-muted">Workflow</td>
                <td className="px-4 py-3 font-mono text-fg">{finding.workflow?.name || "—"}</td>
              </tr>
              <tr className="border-b border-border/50">
                <td className="px-4 py-3 text-xs font-mono text-fg-muted">Step</td>
                <td className="px-4 py-3 font-mono text-fg">{finding.step?.name || "—"}</td>
              </tr>
              <tr className="border-b border-border/50">
                <td className="px-4 py-3 text-xs font-mono text-fg-muted">Target</td>
                <td className="px-4 py-3 font-mono text-fg">{finding.target}</td>
              </tr>
              <tr className="border-b border-border/50">
                <td className="px-4 py-3 text-xs font-mono text-fg-muted">Created By</td>
                <td className="px-4 py-3 font-mono text-fg">{finding.user?.name || finding.user?.email || "—"}</td>
              </tr>
              {finding.humanNote && (
                <tr>
                  <td className="px-4 py-3 text-xs font-mono text-fg-muted">Human Note</td>
                  <td className="px-4 py-3 font-mono text-fg">{finding.humanNote}</td>
                </tr>
              )}
              <tr>
                <td className="px-4 py-3 text-xs font-mono text-fg-muted">Updated</td>
                <td className="px-4 py-3 font-mono text-fg-muted">{new Date(finding.updatedAt).toLocaleDateString()}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="rounded-xl border border-border bg-bg-elevated p-6">
          <h2 className="text-lg font-display font-bold mb-6">Evidence</h2>
          {finding.evidence ? (
            <div className="rounded-lg border border-border p-4 font-mono text-xs text-fg-muted break-all">
              {JSON.stringify(finding.evidence, null, 2)}
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-border p-8 text-center">
              <p className="text-sm text-fg-muted">No evidence attached.</p>
            </div>
          )}
        </div>
      </div>

      <div className="mt-8 rounded-xl border border-border bg-bg-elevated p-6">
        <h2 className="text-lg font-display font-bold mb-4">Related</h2>
        <div className="flex gap-3">
          <Link
            href={finding.asset ? `/dashboard/assets/${finding.asset.id}` : "/dashboard/assets"}
            className="rounded border border-border bg-bg-elevated px-4 py-2 text-sm font-mono text-fg hover:bg-brand-50 transition-colors"
          >
            View Asset
          </Link>
          <Link
            href={finding.workflow ? `/dashboard/workflows/${finding.workflow.id}` : "/dashboard/workflows"}
            className="rounded border border-border bg-bg-elevated px-4 py-2 text-sm font-mono text-fg hover:bg-brand-50 transition-colors"
          >
            View Workflow
          </Link>
          <Link
            href="/dashboard/findings"
            className="rounded border border-border bg-bg-elevated px-4 py-2 text-sm font-mono text-fg hover:bg-brand-50 transition-colors"
          >
            Back to Findings
          </Link>
        </div>
      </div>
    </section>
  );
}