import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { getSession, requirePasswordUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { assetTestStatus } from "@/lib/assets/status";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: { id: string } }): Promise<Metadata> {
  return { title: `Asset — MainStreet Shield` };
}

export default async function AssetDetailPage({ params }: { params: { id: string } }) {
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

  const asset = await db.companyAsset.findUnique({
    where: { id: params.id },
    include: {
      company: { select: { id: true, name: true } },
      group: { select: { id: true, name: true } },
      agentFindings: {
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          title: true,
          accessType: true,
          target: true,
          status: true,
          humanNote: true,
          createdAt: true,
          evidence: true,
        },
      },
    },
  });

  if (!asset) {
    redirect("/dashboard/assets?error=not_found");
  }

  const company = await db.company.findUnique({
    where: { userId: session.userId },
    select: { id: true },
  });

  if (!company || asset.companyId !== company.id) {
    redirect("/dashboard/assets?error=not_found");
  }

  const canManage = user.tier === "5" || user.role === "admin";
  const testStatus = assetTestStatus(asset.agentFindings);

  return (
    <section className="py-8">
      <nav className="mb-6 flex items-center gap-2 text-xs font-mono text-fg-muted">
        <Link
          href="/dashboard/assets"
          className="hover:text-brand-600 dark:hover:text-brand-400"
        >
          ← Assets
        </Link>
        <span className="text-border">/</span>
        <span className="text-fg">{asset.name}</span>
      </nav>

      <div className="mb-8">
        <h1 className="text-3xl font-display font-bold tracking-tight">{asset.name}</h1>
        <p className="text-sm text-fg-muted mt-1">
          {asset.target} · {asset.type}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
        <div className="rounded-xl border border-border bg-bg-elevated p-6">
          <div className="text-xs font-mono text-fg-muted uppercase tracking-wider mb-2">Target</div>
          <div className="text-lg font-mono font-bold text-fg">{asset.target}</div>
        </div>
        <div className="rounded-xl border border-border bg-bg-elevated p-6">
          <div className="text-xs font-mono text-fg-muted uppercase tracking-wider mb-2">Type</div>
          <div className="text-lg font-mono font-bold text-fg">{asset.type}</div>
        </div>
        <div className="rounded-xl border border-border bg-bg-elevated p-6">
          <div className="text-xs font-mono text-fg-muted uppercase tracking-wider mb-2">Test Status</div>
          <div className={`text-lg font-mono font-bold ${testStatus.status === "tested" ? "text-severity-low" : "text-fg-muted"}`}>
            {testStatus.status === "tested" ? "Tested" : "Untested"}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-bg-elevated p-6">
          <div className="text-xs font-mono text-fg-muted uppercase tracking-wider mb-2">Access Tier</div>
          <div className="text-lg font-mono font-bold text-brand-600 dark:text-brand-400">
            Tier {user.tier}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <div className="rounded-xl border border-border bg-bg-elevated p-6">
          <h2 className="text-lg font-display font-bold mb-6">Details</h2>
          <table className="w-full text-sm">
            <tbody>
              <tr className="border-b border-border/50">
                <td className="px-4 py-3 text-xs font-mono text-fg-muted w-1/3">Company</td>
                <td className="px-4 py-3 font-mono text-fg">{asset.company.name}</td>
              </tr>
              <tr className="border-b border-border/50">
                <td className="px-4 py-3 text-xs font-mono text-fg-muted">Group</td>
                <td className="px-4 py-3 font-mono text-fg">{asset.group?.name || "—"}</td>
              </tr>
              <tr className="border-b border-border/50">
                <td className="px-4 py-3 text-xs font-mono text-fg-muted">In Scope</td>
                <td className="px-4 py-3 font-mono text-fg">{asset.inScope ? "Yes" : "No"}</td>
              </tr>
              <tr className="border-b border-border/50">
                <td className="px-4 py-3 text-xs font-mono text-fg-muted">Priority</td>
                <td className="px-4 py-3 font-mono text-fg">{asset.priority}</td>
              </tr>
              <tr className="border-b border-border/50">
                <td className="px-4 py-3 text-xs font-mono text-fg-muted">Created</td>
                <td className="px-4 py-3 font-mono text-fg-muted">{new Date(asset.createdAt).toLocaleDateString()}</td>
              </tr>
              {testStatus.lastTestedAt && (
                <tr>
                  <td className="px-4 py-3 text-xs font-mono text-fg-muted">Last Tested</td>
                  <td className="px-4 py-3 font-mono text-fg-muted">{new Date(testStatus.lastTestedAt).toLocaleDateString()}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="rounded-xl border border-border bg-bg-elevated p-6">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-lg font-display font-bold">Findings ({asset.agentFindings.length})</h2>
            <Link
              href="/dashboard/findings"
              className="text-xs font-mono text-brand-600 hover:text-brand-500 dark:text-brand-400 dark:hover:text-brand-300"
            >
              All findings →
            </Link>
          </div>

          {asset.agentFindings.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-8 text-center">
              <p className="text-sm text-fg-muted">No findings for this asset yet.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-[500px] w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-bg/50">
                  <th className="px-4 py-3 text-left text-xs font-mono font-bold text-fg-muted">Title</th>
                  <th className="px-4 py-3 text-left text-xs font-mono font-bold text-fg-muted">Type</th>
                  <th className="px-4 py-3 text-left text-xs font-mono font-bold text-fg-muted">Status</th>
                  <th className="px-4 py-3 text-left text-xs font-mono font-bold text-fg-muted">Date</th>
                </tr>
              </thead>
              <tbody>
                {asset.agentFindings.map((f) => (
                  <tr key={f.id} className="border-b border-border/50">
                    <td className="px-4 py-3 font-mono text-fg">{f.title}</td>
                    <td className="px-4 py-3 font-mono text-fg-muted">{f.accessType}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-mono border ${
                        f.status === "closed"
                          ? "bg-bg-subtle text-fg-muted dark:bg-bg-subtle dark:text-fg-subtle border-border/50"
                          : f.status === "reviewed"
                          ? "bg-brand-500/10 text-brand-400 dark:text-brand-300 border-brand-500/30"
                          : "bg-severity-critical/10 text-severity-critical dark:text-severity-critical border-severity-critical/30"
                      }`}>
                        {f.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-fg-muted">{new Date(f.createdAt).toLocaleDateString()}</td>
                  </tr>
                ))}
              </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {canManage && (
        <div className="mt-8 rounded-xl border border-border bg-bg-elevated p-6">
          <h2 className="text-lg font-display font-bold mb-4">Management</h2>
          <p className="text-sm text-fg-muted mb-4">
            Tier 5 or admin access. Edit asset details or remove from scope.
          </p>
          <div className="flex gap-3">
            <button className="rounded border border-border bg-bg-elevated px-4 py-2 text-sm font-mono text-fg hover:bg-brand-50 transition-colors">
              Edit Asset
            </button>
            <button className="rounded border border-border/50 px-4 py-2 text-sm font-mono text-fg-muted hover:bg-red-50 transition-colors">
              Remove from Scope
            </button>
          </div>
        </div>
      )}
    </section>
  );
}