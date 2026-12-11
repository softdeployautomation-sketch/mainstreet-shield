import { redirect } from "next/navigation";
import Link from "next/link";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

type NotificationMetadata = {
  deepLink?: string;
  action?: string;
  risk?: string;
  sessionId?: string;
  recordType?: string;
  recordId?: string;
  [key: string]: unknown;
};

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");

  const { status } = await searchParams;
  const statusFilter = status === "pending" ? "pending" : "all";

  const where: Record<string, unknown> = { userId: session.userId };
  if (statusFilter === "pending") {
    where.status = "pending";
  }

  const notifications = await db.notification.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 100,
    select: {
      id: true,
      type: true,
      channel: true,
      status: true,
      subject: true,
      body: true,
      metadata: true,
      sentAt: true,
      readAt: true,
      createdAt: true,
    },
  });

  const pendingCount = notifications.filter(
    (n) =>
      n.status === "pending" &&
      (n.type === "agent_approval_required" || n.type === "workflow_approval"),
  ).length;

  return (
    <section className="py-8">
      <div className="mb-8">
        <Link
          href="/dashboard"
          className="text-xs font-mono text-fg-muted hover:text-brand-600 dark:hover:text-brand-400"
        >
          ← Back to dashboard
        </Link>
        <h1 className="text-3xl font-display font-bold tracking-tight mt-2">
          Notifications
        </h1>
        <p className="text-sm text-fg-muted mt-1">
          {pendingCount} pending approval{pendingCount === 1 ? "" : "s"}
        </p>
      </div>

      <div className="rounded-xl border border-border bg-bg-elevated p-6 mb-6">
        <div className="flex items-center gap-2 mb-4">
          <Link
            href="/dashboard/notifications"
            className={`px-3 py-1.5 rounded text-sm font-mono transition-colors ${
              statusFilter === "all"
                ? "bg-brand-500/10 text-brand-600 border border-brand-500/25"
                : "text-fg-muted hover:text-fg hover:bg-surface-hover border-transparent"
            }`}
          >
            All
          </Link>
          <Link
            href="/dashboard/notifications?status=pending"
            className={`px-3 py-1.5 rounded text-sm font-mono transition-colors ${
              statusFilter === "pending"
                ? "bg-brand-500/10 text-brand-600 border border-brand-500/25"
                : "text-fg-muted hover:text-fg hover:bg-surface-hover border-transparent"
            }`}
          >
            Pending
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="border-b border-border">
                <th className="text-left pb-2 text-xs font-mono text-fg-muted">
                  Created
                </th>
                <th className="text-left pb-2 text-xs font-mono text-fg-muted">
                  Type
                </th>
                <th className="text-left pb-2 text-xs font-mono text-fg-muted">
                  Subject
                </th>
                <th className="text-left pb-2 text-xs font-mono text-fg-muted">
                  Status
                </th>
                <th className="text-left pb-2 text-xs font-mono text-fg-muted">
                  Review
                </th>
              </tr>
            </thead>
            <tbody>
              {notifications.map((n) => {
                const meta = (n.metadata ?? {}) as NotificationMetadata;
                const deepLink = meta.deepLink;
                const created = new Date(n.createdAt).toLocaleString();
                return (
                  <tr
                    key={n.id}
                    className="border-b border-border/50 hover:bg-surface-hover transition-colors"
                  >
                    <td className="py-3 text-xs font-mono text-fg-muted">
                      {created}
                    </td>
                    <td className="py-3 text-xs font-mono text-fg">{n.type}</td>
                    <td className="py-3 text-xs text-fg">{n.subject || "—"}</td>
                    <td className="py-3 text-xs font-mono">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                          n.status === "pending"
                            ? "bg-amber-500/10 text-amber-400 border-amber-500/20"
                            : "bg-surface text-fg-muted border-border"
                        }`}
                      >
                        {n.status}
                      </span>
                    </td>
                    <td className="py-3">
                      {deepLink ? (
                        <Link
                          href={deepLink}
                          className="text-xs font-mono text-brand-600 hover:underline dark:text-brand-400"
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Review →
                        </Link>
                      ) : (
                        <span className="text-xs text-fg-muted">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {notifications.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-4 text-xs text-fg-muted text-center">
                    No notifications.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}