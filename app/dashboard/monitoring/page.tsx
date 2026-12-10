import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "next/link";

import { getSession, requirePasswordUser } from "@/lib/auth";
import { db } from "@/lib/db";

export const metadata: Metadata = {
  title: "Monitoring — MainStreet Shield",
};

export const dynamic = "force-dynamic";

export default async function MonitoringOverviewPage() {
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

  // Tier 5 required for monitoring
  if (user.tier !== "5") {
    return (
      <section className="py-8">
        <div className="mb-8">
          <Link href="/dashboard" className="text-xs font-mono text-fg-muted hover:text-brand-600 dark:hover:text-brand-400">
            ← Back to dashboard
          </Link>
          <h1 className="text-3xl font-display font-bold tracking-tight mt-2">
            Monitoring
          </h1>
        </div>

        <div className="rounded-xl border border-rose-500/30 bg-rose-900/20 p-6 mb-8">
          <h2 className="text-lg font-mono text-rose-600 dark:text-rose-400 mb-2">
            Tier 5 Required
          </h2>
          <p className="text-sm text-fg-muted">
            Monitoring features require Tier 5 access. Your current tier is{" "}
            <span className="font-mono">{user.tier}</span>. Contact an admin to
            upgrade.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="py-8">
      <div className="mb-8">
        <Link href="/dashboard" className="text-xs font-mono text-fg-muted hover:text-brand-600 dark:hover:text-brand-400">
          ← Back to dashboard
        </Link>
        <h1 className="text-3xl font-display font-bold tracking-tight mt-2">
          Monitoring
        </h1>
        <p className="text-sm text-fg-muted mt-1">
          Monitored assets, endpoint status, alerts, and monitoring
          configuration.
        </p>
      </div>

      {/* Honest unavailable state — no backend monitoring APIs exist yet */}
      <div className="rounded-xl border border-severity-critical/30 bg-severity-critical/10 p-6 mb-8">
        <h2 className="text-lg font-mono text-severity-critical mb-2">
          Coming soon
        </h2>
        <p className="text-sm text-fg-muted">
          Monitoring is not yet connected. Live endpoint status, alerting, and
          monitoring data are planned for a future release. No monitoring data
          is available yet.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <a
          href="/dashboard/monitoring/assets"
          className="flex items-center gap-3 rounded-md border border-border bg-bg-elevated p-3 text-sm font-mono text-fg hover:bg-surface-hover transition-colors duration-150"
          aria-disabled="true"
          tabIndex={-1}
        >
          <span className="text-fg-muted text-xs font-mono uppercase tracking-wider">
            coming soon
          </span>
          <span>Monitored assets</span>
        </a>
        <a
          href="/dashboard/monitoring/endpoints"
          className="flex items-center gap-3 rounded-md border border-border bg-bg-elevated p-3 text-sm font-mono text-fg hover:bg-surface-hover transition-colors duration-150"
          aria-disabled="true"
          tabIndex={-1}
        >
          <span className="text-fg-muted text-xs font-mono uppercase tracking-wider">
            coming soon
          </span>
          <span>Endpoint status</span>
        </a>
        <a
          href="/dashboard/monitoring/alerts"
          className="flex items-center gap-3 rounded-md border border-border bg-bg-elevated p-3 text-sm font-mono text-fg hover:bg-surface-hover transition-colors duration-150"
          aria-disabled="true"
          tabIndex={-1}
        >
          <span className="text-fg-muted text-xs font-mono uppercase tracking-wider">
            coming soon
          </span>
          <span>Alerts and activity</span>
        </a>
        <a
          href="/dashboard/monitoring/config"
          className="flex items-center gap-3 rounded-md border border-border bg-bg-elevated p-3 text-sm font-mono text-fg hover:bg-surface-hover transition-colors duration-150"
          aria-disabled="true"
          tabIndex={-1}
        >
          <span className="text-fg-muted text-xs font-mono uppercase tracking-wider">
            not connected
          </span>
          <span>Monitoring configuration</span>
        </a>
      </div>
    </section>
  );
}