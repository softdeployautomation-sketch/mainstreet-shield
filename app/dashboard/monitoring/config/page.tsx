import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "next/link";

import { getSession, requirePasswordUser } from "@/lib/auth";
import { db } from "@/lib/db";

export const metadata: Metadata = {
  title: "Monitoring Configuration — MainStreet Shield",
};

export const dynamic = "force-dynamic";

export default async function MonitoringConfigPage() {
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
          <Link href="/dashboard/monitoring" className="text-xs font-mono text-fg-muted hover:text-brand-600 dark:hover:text-brand-400">
            ← Back to monitoring
          </Link>
          <h1 className="text-3xl font-display font-bold tracking-tight mt-2">
            Monitoring configuration
          </h1>
        </div>

        <div className="rounded-xl border border-rose-500/30 bg-rose-900/20 p-6 mb-8">
          <h2 className="text-lg font-mono text-rose-600 dark:text-rose-400 mb-2">
            Tier 5 Required
          </h2>
          <p className="text-sm text-fg-muted">
            Monitoring configuration requires Tier 5 access. Your current tier
            is <span className="font-mono">{user.tier}</span>. Contact an admin
            to upgrade.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="py-8">
      <div className="mb-8">
        <Link href="/dashboard/monitoring" className="text-xs font-mono text-fg-muted hover:text-brand-600 dark:hover:text-brand-400">
          ← Back to monitoring
        </Link>
        <h1 className="text-3xl font-display font-bold tracking-tight mt-2">
          Monitoring configuration
        </h1>
        <p className="text-sm text-fg-muted mt-1">
          Configure monitoring settings and endpoint targets.
        </p>
      </div>

      {/* Honest unavailable state — no backend monitoring APIs exist yet */}
      <div className="rounded-xl border border-severity-critical/30 bg-severity-critical/10 p-6 mb-8">
        <h2 className="text-lg font-mono text-severity-critical mb-2">
          Not connected
        </h2>
        <p className="text-sm text-fg-muted">
          Monitoring configuration is not yet connected. No monitoring
          configuration options are available yet. This surface will display
          real monitoring settings when the monitoring backend is integrated.
        </p>
      </div>
    </section>
  );
}