import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { getSession, requirePasswordUser } from "@/lib/auth";
import { db } from "@/lib/db";

export const metadata: Metadata = {
  title: "Integrations — MainStreet Shield",
};

export const dynamic = "force-dynamic";

const INTEGRATIONS = [
  {
    id: "cline",
    label: "Cline (MSS Agent)",
    description:
      "Connected Cline OAuth account used by the MSS Agent chat. Real integration — manages auth sessions, device-code login, and API keys.",
    status: "connected",
    category: "security",
    notes: "Auth session stored in ClineAuthSession. Revoke via Settings → Cline → Sign out of Cline.",
    feature: "Real — OAuth token storage + device-code auth",
  },
  {
    id: "slack",
    label: "Slack",
    description: "Slack channel notifications for findings and scan events.",
    status: "disabled",
    category: "notification",
    notes: "No Slack integration exists in this backend. Add honestly — never pretend data exists.",
    feature: "Not implemented — no Slack webhook/events model",
  },
  {
    id: "github",
    label: "GitHub",
    description: "GitHub repository integration for findings export.",
    status: "disabled",
    category: "source",
    notes: "No GitHub integration exists. Add honestly — never fabricate data.",
    feature: "Not implemented — no GitHub API client or webhook",
  },
  {
    id: "jira",
    label: "Jira",
    description: "Jira ticket creation from AgentFinding rows.",
    status: "disabled",
    category: "ticketing",
    notes: "No Jira integration exists. Add honestly — never invent capabilities.",
    feature: "Not implemented — no Jira client or sync logic",
  },
  {
    id: "webhooks",
    label: "Webhooks",
    description: "Outbound webhook targets for scan completion events.",
    status: "disabled",
    category: "automation",
    notes: "No Webhook model exists. Scan events go to AgentScanEvent (real) but not to webhooks.",
    feature: "Not implemented — no webhook dispatch or URL registry",
  },
];

export default async function IntegrationsPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  const pw = await requirePasswordUser(session);
  if (!pw.user) redirect("/login");
  if (pw.needPassword) redirect("/settings?need-password=1");

  const user = await db.user.findUnique({
    where: { id: session.userId },
    select: { id: true, email: true, name: true, tier: true, role: true },
  });

  if (!user) redirect("/login");

  return (
    <section className="py-8">
      <div className="mb-8">
        <a href="/dashboard" className="text-xs font-mono text-fg-muted hover:text-brand-600 dark:hover:text-brand-400">
          ← Back to dashboard
        </a>
        <h1 className="text-3xl font-display font-bold tracking-tight mt-2">
          Integrations
        </h1>
        <p className="text-sm text-fg-muted mt-1">
          Connect third-party services to MainStreet Shield. Only real,
          implemented integrations are shown. Unimplemented integrations are
          disabled honestly — no fake data, no pretend capabilities.
        </p>
      </div>

      <div className="space-y-3">
        {INTEGRATIONS.map((integration) => (
          <div
            key={integration.id}
            className={`rounded-xl border p-4 ${integration.status === "connected" ? "border-border bg-bg-elevated" : "border-border/50 bg-bg/50"}`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex-1">
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-lg font-bold text-fg">
                    {integration.label}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-mono ${
                      integration.status === "connected"
                        ? "bg-emerald-500/10 text-emerald-400 border border-emerald-400"
                        : "bg-bg-subtle text-fg-muted border border-border/50"
                    }`}
                  >
                    {integration.status === "connected" ? "Connected" : "Disabled"}
                  </span>
                </div>
                <p className="text-sm text-fg-muted mb-3">
                  {integration.description}
                </p>
                <div className="space-y-1 text-xs text-fg-muted">
                  <div className="flex gap-2">
                    <span className="font-mono">Category:</span>
                    <span>{integration.category}</span>
                  </div>
                  <div className="font-mono bg-bg-elevated/50 p-2 rounded border border-border/30">
                    {integration.feature}
                  </div>
                  <div className="mt-1">{integration.notes}</div>
                </div>
              </div>
              {integration.status === "connected" ? (
                <div className="flex flex-col items-end gap-2">
                  <a
                    href="/settings"
                    className="text-xs font-mono text-brand-600 hover:text-brand-500 dark:text-brand-400 dark:hover:text-brand-300"
                  >
                    Manage →
                  </a>
                </div>
              ) : null}
            </div>
          </div>
        ))}
      </div>

      <div className="mt-8 rounded-xl border border-border bg-bg-elevated p-6">
        <h2 className="text-lg font-display font-bold mb-4">How connections work</h2>
        <ul className="list-disc list-inside space-y-2 text-sm text-fg-muted">
          <li>
            <strong>Cline</strong> — the only real integration. OAuth device-code
            login stores an encrypted access token in ClineAuthSession. Used by
            MSS Agent chat at /dashboard/agent.
          </li>
          <li>
            <strong>Others are disabled honestly.</strong> Slack, GitHub, Jira,
            and Webhooks have no backend models, API clients, or dispatch logic.
            They are listed so you know what is missing — not to pretend they
            work.
          </li>
        </ul>
      </div>
    </section>
  );
}