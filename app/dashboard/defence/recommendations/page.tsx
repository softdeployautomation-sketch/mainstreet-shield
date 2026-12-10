import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "next/link";

import { getSession, requirePasswordUser } from "@/lib/auth";
import { db } from "@/lib/db";

export const metadata: Metadata = {
  title: "Security Recommendations — MainStreet Shield",
};

export const dynamic = "force-dynamic";

export default async function SecurityRecommendationsPage() {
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

  if (user.tier !== "5") {
    return (
      <section className="py-8">
        <div className="mb-8">
          <Link href="/dashboard/defence" className="text-xs font-mono text-fg-muted hover:text-brand-600 dark:hover:text-brand-400">
            ← Back to Defence
          </Link>
          <h1 className="text-3xl font-display font-bold tracking-tight mt-2">
            Security Recommendations
          </h1>
        </div>

        <div className="rounded-xl border border-rose-500/30 bg-rose-900/20 p-6 mb-8">
          <h2 className="text-lg font-mono text-rose-600 dark:text-rose-400 mb-2">
            Tier 5 Required
          </h2>
          <p className="text-sm text-fg-muted">
            Defence features require Tier 5 access. Your current tier is{" "}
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
        <Link href="/dashboard/defence" className="text-xs font-mono text-fg-muted hover:text-brand-600 dark:hover:text-brand-400">
          ← Back to Defence
        </Link>
        <h1 className="text-3xl font-display font-bold tracking-tight mt-2">
          Security Recommendations
        </h1>
        <p className="text-sm text-fg-muted mt-1">
          Prioritized security recommendations based on assessment findings.
        </p>
      </div>

      {/* Honest unavailable state — no backend defence APIs exist yet */}
      <div className="rounded-xl border border-severity-critical/30 bg-severity-critical/10 p-6 mb-8">
        <h2 className="text-lg font-mono text-severity-critical mb-2">
          Coming soon
        </h2>
        <p className="text-sm text-fg-muted">
          Security recommendations are not yet connected. Prioritized
          recommendations based on assessment findings are planned for a future
          release. No recommendations are available yet.
        </p>
      </div>
    </section>
  );
}