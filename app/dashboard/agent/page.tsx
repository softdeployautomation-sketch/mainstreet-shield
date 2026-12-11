import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { getSession, requirePasswordUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { AgentWorkspace } from "@/components/agent-workspace";

export const metadata: Metadata = {
  title: "AI Agent — MainStreet Shield",
};

export const dynamic = "force-dynamic";

export default async function AgentPage(
  searchParams: Promise<{ session?: string; approval?: string }>,
) {
  const { session: initialSessionId, approval: focusApprovalId } =
    await searchParams;

  const session = await getSession();
  if (!session) redirect("/login");

  // S0-2: require password — redirect to Settings to create one
  const pw = await requirePasswordUser(session);
  if (!pw.user) redirect("/login");
  if (pw.needPassword) redirect("/settings?need-password=1");

  const user = await db.user.findUnique({
    where: { id: session.userId },
    select: { id: true, email: true, name: true, tier: true, role: true },
  });

  if (!user) redirect("/login");

  // Tier 3+ required to run agents
  if (user.tier !== "3" && user.tier !== "5") {
    return (
      <section className="py-8">
        <div className="mb-8">
          <a href="/dashboard" className="text-xs font-mono text-fg-muted hover:text-brand-600 dark:hover:text-brand-400">
            ← Back to dashboard
          </a>
          <h1 className="text-3xl font-display font-bold tracking-tight mt-2">
            AI Agent
          </h1>
        </div>

        <div className="rounded-xl border border-rose-500/30 bg-rose-900/20 p-6 mb-8">
          <h2 className="text-lg font-mono text-rose-600 dark:text-rose-400 mb-2">
            Tier 3 Required
          </h2>
          <p className="text-sm text-fg-muted">
            Running MSS Agent (Cline-powered) security sessions requires Tier 3
            or higher access. Your current tier is{" "}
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
        <a href="/dashboard" className="text-xs font-mono text-fg-muted hover:text-brand-600 dark:hover:text-brand-400">
          ← Back to dashboard
        </a>
        <h1 className="text-3xl font-display font-bold tracking-tight mt-2">
          AI Agent
        </h1>
        <p className="text-sm text-fg-muted mt-1">
          Connect the MSS Agent (Cline-powered) to your security research
          environment. Human approval required for destructive commands.
        </p>
      </div>

      <AgentWorkspace
        initialSessionId={initialSessionId ?? undefined}
        focusApprovalId={focusApprovalId ?? undefined}
      />
    </section>
  );
}
