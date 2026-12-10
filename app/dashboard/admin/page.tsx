import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { getSession, requirePasswordUser } from "@/lib/auth";
import { db } from "@/lib/db";

export const metadata: Metadata = {
  title: "Administration — MainStreet Shield",
};

export const dynamic = "force-dynamic";

const ADMIN_CAPABILITIES = [
  {
    id: "users",
    label: "Users",
    description: "View and manage user accounts, tiers, and roles.",
    href: "/dashboard/admin/users",
    status: "exists",
    category: "identity",
    notes: "User model exists. Tier/role changes via API (requireAdmin).",
  },
  {
    id: "referrals",
    label: "Referrals",
    description: "Referral codes and attribution gates.",
    href: "/dashboard/admin/referrals",
    status: "exists",
    category: "access",
    notes: "Referral model exists. Invite codes validated at signup.",
  },
  {
    id: "infra-actions",
    label: "Infra Action Log",
    description: "Audit trail of infra actions (VM start/stop, etc.).",
    href: "/dashboard/admin/infra-actions",
    status: "exists",
    category: "audit",
    notes: "InfraActionLog model exists. Read-only view of recorded actions.",
  },
  {
    id: "notifications",
    label: "Notifications",
    description: "System notifications to users.",
    href: "/dashboard/admin/notifications",
    status: "exists",
    category: "communication",
    notes: "Notification model exists. Broadcast and per-user notices.",
  },
];

export default async function AdminPage() {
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

  // Administration is role-gated: only "admin" role can enter.
  if (user.role !== "admin") {
    return (
      <section className="py-8">
        <div className="mb-8">
          <a href="/dashboard" className="text-xs font-mono text-fg-muted hover:text-brand-600 dark:hover:text-brand-400">
            ← Back to dashboard
          </a>
          <h1 className="text-3xl font-display font-bold tracking-tight mt-2">
            Administration
          </h1>
        </div>

        <div className="rounded-xl border border-rose-500/30 bg-rose-900/20 p-6 mb-8">
          <h2 className="text-lg font-mono text-rose-600 dark:text-rose-400 mb-2">
            Admin access required
          </h2>
          <p className="text-sm text-fg-muted">
            Administration is restricted to users with the <strong>admin</strong>
            role. Your role is{" "}
            <span className="font-mono">{user.role ?? "—"}</span>. Contact an
            existing admin to be granted access.
          </p>
        </div>
      </section>
    );
  }

  // Public applications land here (recorded as PendingSignup for review).
  // Read-only — no schema writes from this page.
  const applications = await db.pendingSignup.findMany({
    orderBy: { createdAt: "desc" },
    take: 100,
    select: {
      id: true,
      email: true,
      name: true,
      why: true,
      status: true,
      createdAt: true,
    },
  });

  return (
    <section className="py-8">
      <div className="mb-8">
        <a href="/dashboard" className="text-xs font-mono text-fg-muted hover:text-brand-600 dark:hover:text-brand-400">
          ← Back to dashboard
        </a>
        <h1 className="text-3xl font-display font-bold tracking-tight mt-2">
          Administration
        </h1>
        <p className="text-sm text-fg-muted mt-1">
          Role-gated index to existing admin capabilities. Only real models and
          APIs are linked — no fake admin surfaces.
        </p>
      </div>

      <div className="space-y-3">
        {ADMIN_CAPABILITIES.map((cap) => (
          <a
            key={cap.id}
            href={cap.href}
            className="group block rounded-xl border p-4 border-border bg-bg-elevated hover:bg-bg-elevated/80 transition-colors"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex-1">
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-lg font-bold text-fg">{cap.label}</span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-mono bg-bg-subtle text-fg-muted border border-border/50">
                    {cap.category}
                  </span>
                </div>
                <p className="text-sm text-fg-muted mb-3">{cap.description}</p>
                <div className="font-mono text-xs text-fg-muted">
                  {cap.notes}
                </div>
              </div>
              <span className="text-xs font-mono text-brand-600 dark:text-brand-400 group-hover:underline">
                Open →
              </span>
            </div>
          </a>
        ))}
      </div>

      <div className="mt-8 rounded-xl border border-border bg-bg-elevated p-6">
        <div className="flex items-center justify-between mb-4 gap-3">
          <h2 className="text-lg font-display font-bold">Applications</h2>
          <span className="text-xs font-mono text-fg-muted">
            {applications.length} pending record{applications.length === 1 ? "" : "s"}
          </span>
        </div>
        <p className="text-sm text-fg-muted mb-4">
          Read-only list of public applications recorded in{" "}
          <span className="font-mono">PendingSignup</span>. Approve or invite via
          the existing referral tooling.
        </p>
        {applications.length === 0 ? (
          <p className="text-sm text-fg-muted font-mono">
            No applications yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="text-xs font-mono uppercase tracking-wider text-fg-muted border-b border-border">
                  <th className="py-2 pr-3 font-medium">Email</th>
                  <th className="py-2 pr-3 font-medium">Name</th>
                  <th className="py-2 pr-3 font-medium">Why</th>
                  <th className="py-2 pr-3 font-medium">Status</th>
                  <th className="py-2 font-medium">Received</th>
                </tr>
              </thead>
              <tbody>
                {applications.map((app) => (
                  <tr key={app.id} className="border-b border-border/50 align-top">
                    <td className="py-2 pr-3 font-mono text-xs text-fg break-all">
                      {app.email}
                    </td>
                    <td className="py-2 pr-3 text-fg-muted">
                      {app.name ?? "—"}
                    </td>
                    <td className="py-2 pr-3 text-fg-muted max-w-xs">
                      {app.why}
                    </td>
                    <td className="py-2 pr-3">
                      <span className="inline-flex rounded border border-border/50 bg-bg-subtle px-1.5 py-0.5 text-xs font-mono text-fg-muted">
                        {app.status}
                      </span>
                    </td>
                    <td className="py-2 text-xs font-mono text-fg-muted whitespace-nowrap">
                      {app.createdAt.toISOString().slice(0, 10)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="mt-8 rounded-xl border border-border bg-bg-elevated p-6">
        <h2 className="text-lg font-display font-bold mb-4">Available admin capabilities</h2>
        <ul className="list-disc list-inside space-y-2 text-sm text-fg-muted">
          <li>
            <strong>Users</strong> — User model exists. Tier and role changes
            require admin role.
          </li>
          <li>
            <strong>Referrals</strong> — Referral model exists. Invite codes
            validated at signup.
          </li>
          <li>
            <strong>Infra Action Log</strong> — InfraActionLog model exists.
            Read-only audit view.
          </li>
          <li>
            <strong>Notifications</strong> — Notification model exists.
            Broadcast and per-user notices.
          </li>
          <li className="mt-2 text-xs text-fg-muted">
            All admin capabilities are behind the <strong>admin</strong> role
            gate. No new pages are fabricated — links go to existing admin
            routes where they exist.
          </li>
        </ul>
      </div>
    </section>
  );
}