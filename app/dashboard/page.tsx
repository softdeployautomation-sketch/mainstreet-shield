import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  Activity,
  ArrowUpRight,
  Boxes,
  Radar,
  ShieldCheck,
  Workflow,
} from "lucide-react";

import { deleteSession, getSession, requirePasswordUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { assetTestStatus } from "@/lib/assets/status";
import { DashboardRefresh } from "@/components/dashboard/dashboard-refresh";
import { classifyWorkflow, isActiveByClass } from "@/lib/workflows/classify";

export const metadata: Metadata = {
  title: "Dashboard — MainStreet Shield",
};

export const dynamic = "force-dynamic";
export const revalidate = 0;

const tierLabels: Record<string, string> = {
  "1": "Tier 1 - Explorer",
  "3": "Tier 3 - Researcher",
  "5": "Tier 5 - Full Access",
};

const tierDescriptions: Record<string, string> = {
  "1": "Explore lab tools, view assets and workflows.",
  "3": "Run MSS Agent sessions and view all lab tools.",
  "5": "Create VMs, run agents, manage company assets and workflows.",
};

type AssetStatus = "tested" | "untested";

function statusBadge(status: AssetStatus) {
  return status === "tested"
    ? "border-severity-low/30 bg-severity-low/10 text-severity-low"
    : "border-border bg-bg-subtle text-fg-muted";
}

export default async function DashboardPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  // S0-2: require password — redirect to Settings to create one
  const pw = await requirePasswordUser(session);
  if (!pw.user) {
    // Stale session for a deleted/nonexistent account — clear it and show a
    // clear error instead of redirecting to /login (which bounces back to /)
    await deleteSession();
    redirect("/?error=account_not_found");
  }
  if (pw.needPassword) redirect("/settings?need-password=1");

  const user = await db.user.findUnique({
    where: { id: session.userId },
    select: { id: true, email: true, name: true, role: true, tier: true, createdAt: true },
  });

  const company = await db.company.findUnique({
    where: { userId: session.userId },
    include: {
      assets: {
        orderBy: { createdAt: "desc" },
        include: {
          agentFindings: {
            select: { createdAt: true, evidence: true },
            orderBy: { createdAt: "desc" },
          },
        },
      },
      workflows: {
        include: {
          steps: { orderBy: { order: "asc" } },
          workflowTriggers: { select: { maxRuns: true } },
          workflowRuns: { orderBy: { startedAt: "desc" }, take: 1, select: { status: true } },
        },
        orderBy: { updatedAt: "desc" },
      },
    },
  });

  const assetRows = (company?.assets ?? []).map((asset) => ({
    ...asset,
    test: assetTestStatus(asset.agentFindings),
  }));
  const workflows = company?.workflows ?? [];

  const totalAssets = assetRows.length;
  const testedAssets = assetRows.filter((a) => a.test.status === "tested").length;
  const untestedAssets = totalAssets - testedAssets;
  const coverage = totalAssets > 0 ? Math.round((testedAssets / totalAssets) * 100) : 0;
  const activeWorkflows = workflows.filter((w) => {
    const cls = classifyWorkflow({ id: w.id, workflowTriggers: w.workflowTriggers });
    const lastRun = w.workflowRuns?.[0] ? { status: w.workflowRuns[0].status } : null;
    return isActiveByClass(cls, lastRun);
  }).length;
  const totalWorkflows = workflows.length;
  const canCreateVM = user?.tier === "5";
  const canRunAgents = user?.tier === "3" || user?.tier === "5";
  const tier = user?.tier ?? "1";
  const recentAssets = assetRows.slice(0, 6);
  const recentWorkflows = workflows.slice(0, 5);
  const coverageDash = `${Math.max(0, Math.min(100, coverage)) * 2.64} 264`;

  return (
    <section className="py-6 md:py-8">
      {/* Header */}
      <div className="animate-fade-up mb-8 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-brand-500/25 bg-brand-500/10 px-3 py-1 text-[10px] font-mono uppercase tracking-[0.22em] text-brand-700 dark:text-brand-300">
            <span className="status-led h-1.5 w-1.5 rounded-full bg-brand-500 text-brand-500" aria-hidden="true" />
            Security operations
          </div>
          <h1 className="text-3xl font-display font-bold tracking-tight md:text-4xl">
            Operations <span className="text-flow">overview</span>
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-fg-muted">
            Live view of your attack surface, workflow status, and lab access
            for <span className="font-mono text-fg">{company?.name ?? "your organization"}</span>.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <DashboardRefresh />
          <Link
            href="/dashboard/assets"
            className="pressable pressable-glow inline-flex items-center gap-2 rounded-md bg-brand-600 px-3 py-2 text-xs font-mono font-bold text-white hover:bg-brand-500"
          >
            Manage assets
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {/* KPI row */}
      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="animate-fade-up card-lift relative overflow-hidden rounded-xl border border-border bg-bg-elevated p-5" style={{ animationDelay: "40ms" }}>
          <div className="pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full bg-brand-500/10 blur-2xl" aria-hidden="true" />
          <div className="mb-3 flex items-center justify-between">
            <span className="text-[10px] font-mono uppercase tracking-[0.18em] text-fg-muted">Tracked assets</span>
            <Boxes className="h-4 w-4 text-brand-500" aria-hidden="true" />
          </div>
          <div className="font-mono text-3xl font-bold tabular">{totalAssets}</div>
          <div className="mt-1 text-xs text-fg-muted">{testedAssets} tested · {untestedAssets} untested</div>
        </div>

        <div className="animate-fade-up card-lift relative overflow-hidden rounded-xl border border-border bg-bg-elevated p-5" style={{ animationDelay: "90ms" }}>
          <div className="pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full bg-severity-low/10 blur-2xl" aria-hidden="true" />
          <div className="mb-3 flex items-center justify-between">
            <span className="text-[10px] font-mono uppercase tracking-[0.18em] text-fg-muted">Active workflows</span>
            <Activity className="h-4 w-4 text-severity-low" aria-hidden="true" />
          </div>
          <div className="font-mono text-3xl font-bold tabular">{activeWorkflows}</div>
          <div className="mt-1 text-xs text-fg-muted">{totalWorkflows} total configured</div>
        </div>

        <div className="animate-fade-up card-lift relative overflow-hidden rounded-xl border border-border bg-bg-elevated p-5" style={{ animationDelay: "140ms" }}>
          <div className="pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full bg-cyan-400/10 blur-2xl" aria-hidden="true" />
          <div className="mb-3 flex items-center justify-between">
            <span className="text-[10px] font-mono uppercase tracking-[0.18em] text-fg-muted">Test coverage</span>
            <Radar className="h-4 w-4 text-cyan-400" aria-hidden="true" />
          </div>
          <div className="font-mono text-3xl font-bold tabular">{coverage}%</div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-bg-subtle">
            <div
              className="h-full rounded-full bg-gradient-to-r from-brand-500 to-cyan-400 transition-[width] duration-700 ease-out"
              style={{ width: `${coverage}%` }}
            />
          </div>
        </div>

        <div className="animate-fade-up card-lift relative overflow-hidden rounded-xl border border-border bg-bg-elevated p-5" style={{ animationDelay: "190ms" }}>
          <div className="pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full bg-accent-500/10 blur-2xl" aria-hidden="true" />
          <div className="mb-3 flex items-center justify-between">
            <span className="text-[10px] font-mono uppercase tracking-[0.18em] text-fg-muted">Access tier</span>
            <ShieldCheck className="h-4 w-4 text-accent-500" aria-hidden="true" />
          </div>
          <div className="font-mono text-3xl font-bold tabular">Tier {tier}</div>
          <div className="mt-1 text-xs text-fg-muted">{tierLabels[tier] ?? "Custom access"}</div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Main column */}
        <div className="space-y-6 lg:col-span-2">
          {/* Assets to test */}
          <section className="animate-fade-up rounded-xl border border-border bg-bg-elevated" style={{ animationDelay: "120ms" }}>
            <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
              <div>
                <h2 className="text-sm font-display font-bold">Assets to test</h2>
                <p className="mt-0.5 text-xs text-fg-muted">Newest targets in your company scope.</p>
              </div>
              <Link href="/dashboard/assets" className="pressable inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1.5 text-[11px] font-mono text-fg-muted hover:text-fg">
                All assets <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
              </Link>
            </div>

            {totalAssets === 0 ? (
              <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
                <div className="glow-border mb-4 flex h-14 w-14 items-center justify-center rounded-xl border border-border bg-bg-subtle">
                  <Boxes className="h-6 w-6 text-brand-500" aria-hidden="true" />
                </div>
                <p className="text-sm font-medium text-fg">No assets in scope yet</p>
                <p className="mt-1 max-w-sm text-xs text-fg-muted">
                  Add domains, IPs, or URLs you want to secure. Tier 5 and admins can manage assets.
                </p>
                <Link href="/dashboard/assets" className="pressable pressable-glow mt-4 inline-flex items-center gap-2 rounded-md bg-brand-600 px-3 py-2 text-xs font-mono font-bold text-white hover:bg-brand-500">
                  Add your first asset <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-border bg-bg/40">
                      <th className="px-5 py-3 text-[10px] font-mono font-bold uppercase tracking-wider text-fg-muted">Target</th>
                      <th className="px-3 py-3 text-[10px] font-mono font-bold uppercase tracking-wider text-fg-muted">Type</th>
                      <th className="px-3 py-3 text-[10px] font-mono font-bold uppercase tracking-wider text-fg-muted">Status</th>
                      <th className="px-3 py-3 text-[10px] font-mono font-bold uppercase tracking-wider text-fg-muted">Last tested</th>
                      <th className="px-5 py-3" />
                    </tr>
                  </thead>
                  <tbody>
                    {recentAssets.map((asset) => (
                      <tr key={asset.id} className="group border-b border-border/60 last:border-0 hover:bg-surface-hover/60">
                        <td className="px-5 py-3">
                          <Link href={`/dashboard/assets/${asset.id}`} className="font-mono text-fg hover:text-brand-500 truncate block max-w-xs">
                            {asset.target}
                          </Link>
                          {asset.name ? <div className="text-[11px] text-fg-muted truncate max-w-xs">{asset.name}</div> : null}
                        </td>
                        <td className="px-3 py-3 font-mono text-xs text-fg-muted">{asset.type}</td>
                        <td className="px-3 py-3">
                          <span className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-mono ${statusBadge(asset.test.status)}`}>
                            <span className={`h-1.5 w-1.5 rounded-full ${asset.test.status === "tested" ? "bg-severity-low" : "bg-fg-subtle"}`} aria-hidden="true" />
                            {asset.test.status === "tested" ? "Tested" : "Untested"}
                          </span>
                        </td>
                        <td className="px-3 py-3 font-mono text-xs text-fg-muted">
                          {asset.test.lastTestedAt ? new Date(asset.test.lastTestedAt).toLocaleDateString() : "—"}
                        </td>
                        <td className="px-5 py-3 text-right">
                          <Link href={`/dashboard/assets/${asset.id}`} className="pressable inline-flex rounded-md border border-border p-1.5 text-fg-muted hover:border-brand-500/40 hover:text-brand-500" aria-label={`Open ${asset.target}`}>
                            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Workflows */}
          <section className="animate-fade-up rounded-xl border border-border bg-bg-elevated" style={{ animationDelay: "180ms" }}>
            <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
              <div>
                <h2 className="text-sm font-display font-bold">Workflows</h2>
                <p className="mt-0.5 text-xs text-fg-muted">Latest automated test flows.</p>
              </div>
              <Link href="/dashboard/workflows" className="pressable inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1.5 text-[11px] font-mono text-fg-muted hover:text-fg">
                All workflows <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
              </Link>
            </div>

            {totalWorkflows === 0 ? (
              <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-border bg-bg-subtle">
                  <Workflow className="h-5 w-5 text-brand-500" aria-hidden="true" />
                </div>
                <p className="text-sm font-medium text-fg">No workflows yet</p>
                <p className="mt-1 max-w-sm text-xs text-fg-muted">
                  Create automated workflows to run repeatable tests against your assets.
                </p>
                <Link href="/dashboard/workflows" className="pressable mt-4 inline-flex items-center gap-2 rounded-md border border-border px-3 py-2 text-xs font-mono text-fg hover:border-brand-500/40">
                  Open workflows <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            ) : (
              <ul className="divide-y divide-border/60">
                {recentWorkflows.map((wf) => (
                  <li key={wf.id}>
                    <Link href={`/dashboard/workflows/${wf.id}`} className="pressable flex items-center gap-3 px-5 py-3 hover:bg-surface-hover/60">
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500" aria-hidden="true" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm text-fg">{wf.name}</span>
                        <span className="mt-0.5 block font-mono text-[10px] uppercase tracking-wider text-fg-muted">{wf.status ?? "draft"}</span>
                      </span>
                      <span className="shrink-0 font-mono text-[11px] text-fg-muted">{new Date(wf.updatedAt).toLocaleDateString()}</span>
                      <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-fg-muted" aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* Side column */}
        <div className="space-y-6">
          {/* Posture */}
          <section className="animate-fade-up rounded-xl border border-border bg-bg-elevated p-5" style={{ animationDelay: "160ms" }}>
            <h2 className="text-sm font-display font-bold">Coverage posture</h2>
            <div className="mt-4 flex items-center gap-5">
              <div className="relative h-28 w-28 shrink-0">
                <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden="true">
                  <circle cx="50" cy="50" r="42" fill="none" stroke="var(--border)" strokeWidth="8" />
                  <circle
                    cx="50"
                    cy="50"
                    r="42"
                    fill="none"
                    stroke="var(--color-brand-500)"
                    strokeWidth="8"
                    strokeLinecap="round"
                    strokeDasharray={coverageDash}
                    className="transition-[stroke-dasharray] duration-700 ease-out"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="font-mono text-2xl font-bold tabular">{coverage}%</span>
                  <span className="text-[9px] font-mono uppercase tracking-widest text-fg-muted">tested</span>
                </div>
              </div>
              <dl className="min-w-0 flex-1 space-y-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-fg-muted">Tested</dt>
                  <dd className="font-mono text-severity-low">{testedAssets}</dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-fg-muted">Untested</dt>
                  <dd className="font-mono text-fg">{untestedAssets}</dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-fg-muted">Tracked</dt>
                  <dd className="font-mono text-fg">{totalAssets}</dd>
                </div>
              </dl>
            </div>
          </section>

          {/* Quick actions */}
          <section className="animate-fade-up rounded-xl border border-border bg-bg-elevated p-2" style={{ animationDelay: "210ms" }}>
            <h2 className="px-3 pb-1 pt-2 text-[10px] font-mono font-bold uppercase tracking-[0.18em] text-fg-muted">Quick actions</h2>
            <div className="space-y-1">
              {[
                { label: "Open AI Agent", href: "/dashboard/agent", hint: canRunAgents ? "Tier 3+" : "Tier 3 required", icon: Radar },
                { label: "Browse findings", href: "/dashboard/findings", hint: "Evidence", icon: ShieldCheck },
                { label: "Reports", href: "/dashboard/reports", hint: "Export", icon: Activity },
                { label: "Lab console", href: "/shield", hint: canCreateVM ? "Tier 5" : "Tier 5 required", icon: Workflow },
              ].map((action) => (
                <Link key={action.href} href={action.href} className="pressable flex items-center gap-3 rounded-md px-3 py-2.5 text-sm text-fg-muted hover:bg-surface-hover hover:text-fg">
                  <action.icon className="h-4 w-4 shrink-0 text-brand-500" aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate">{action.label}</span>
                  <span className="shrink-0 font-mono text-[10px] uppercase tracking-wider text-fg-subtle">{action.hint}</span>
                </Link>
              ))}
            </div>
          </section>

          {/* Lab access */}
          <section className="animate-fade-up glow-border rounded-xl border border-border bg-bg-elevated p-5" style={{ animationDelay: "240ms" }}>
            <div className="flex items-center gap-2">
              <span className="status-led h-1.5 w-1.5 rounded-full bg-brand-500 text-brand-500" aria-hidden="true" />
              <h2 className="text-sm font-display font-bold">Lab access</h2>
            </div>
            <p className="mt-2 text-xs text-fg-muted">
              Linux VM with GUI and noVNC console. Status is managed from the Lab Console.
            </p>
            <div className="mt-4 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-fg-muted">VM control</span>
                <span className="font-mono text-fg">{canCreateVM ? "Enabled" : "Tier 5 required"}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-fg-muted">Agent access</span>
                <span className="font-mono text-fg">{canRunAgents ? "Enabled" : "Tier 3 required"}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-fg-muted">Your tier</span>
                <span className="font-mono text-brand-500">Tier {tier}</span>
              </div>
            </div>
            <p className="mt-3 text-[11px] text-fg-muted">{tierDescriptions[tier] ?? ""}</p>
            <Link
              href="/shield"
              className={`pressable mt-4 inline-flex w-full items-center justify-center gap-2 rounded-md px-3 py-2 text-xs font-mono font-bold ${
                canCreateVM
                  ? "bg-brand-600 text-white hover:bg-brand-500"
                  : "border border-border bg-bg-subtle text-fg-muted"
              }`}
            >
              {canCreateVM ? "Open Lab Console" : "View Lab Console"}
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </section>
        </div>
      </div>
    </section>
  );
}
