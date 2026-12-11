import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { WorkflowTabSelector } from "@/components/workflow-tab-selector";

import { getSession, requirePasswordUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { WorkflowList, type WorkflowListItem } from "@/components/workflow-list";
import { classifyWorkflow, isActiveByClass, type WorkflowClass } from "@/lib/workflows/classify";

export const metadata: Metadata = {
  title: "Workflows — MainStreet Shield",
};

export const dynamic = "force-dynamic";

export default async function WorkflowsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");

  const pw = await requirePasswordUser(session);
  if (!pw.user) redirect("/login");
  if (pw.needPassword) redirect("/settings?need-password=1");

  const sp = await searchParams;
  const tab = sp.tab === "onetime" ? "onetime" : "active";

  const company = await db.company.findUnique({
    where: { userId: session.userId },
    include: {
      workflows: {
        include: {
          steps: { orderBy: { order: "asc" } },
          workflowTriggers: { orderBy: { id: "asc" }, take: 1 },
          workflowRuns: { orderBy: { startedAt: "desc" }, take: 1 },
        },
        orderBy: { updatedAt: "desc" },
      },
    },
  });

  const allWorkflows = (company?.workflows ?? []).map((w) => ({
    id: w.id,
    name: w.name,
    description: w.description,
    status: w.status,
    createdAt: w.createdAt.toISOString(),
    updatedAt: w.updatedAt.toISOString(),
    steps: w.steps.map((s) => ({
      id: s.id,
      name: s.name,
      tool: s.tool,
      status: s.status,
    })),
    trigger: w.workflowTriggers?.[0] || null,
    lastRun: w.workflowRuns?.[0]
      ? {
          status: w.workflowRuns[0].status,
          startedAt: w.workflowRuns[0].startedAt?.toISOString() ?? null,
        }
      : null,
    _class: classifyWorkflow({ id: w.id, workflowTriggers: w.workflowTriggers }),
  })) as (WorkflowListItem & { _class: WorkflowClass })[];

  const activeWorkflows = allWorkflows.filter((w) => isActiveByClass(w._class, w.lastRun));
  const oneTimeWorkflows = allWorkflows.filter((w) => w._class === "one_time");

  const canCreate =
    pw.user.tier === "5" || pw.user.role === "admin" || allWorkflows.length >= 0;

  const tabCounts = {
    active: activeWorkflows.length,
    onetime: oneTimeWorkflows.length,
  };

  return (
    <section className="py-8">
      <div className="mb-8 flex items-end justify-between gap-4 flex-wrap">
        <div>
          <Link
            href="/dashboard"
            className="text-xs font-mono text-fg-muted hover:text-brand-600 dark:hover:text-brand-400"
          >
            ← Back to dashboard
          </Link>
          <h1 className="text-3xl font-display font-bold tracking-tight mt-2">
            Workflows
          </h1>
          <p className="mt-1 text-sm text-fg-muted">
            Automated test workflows and results ({allWorkflows.length})
          </p>
        </div>
        {canCreate ? (
          <Link
            href="/dashboard/workflows/new"
            className="rounded bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-500"
          >
            New workflow
          </Link>
        ) : null}
      </div>

      <div className="mb-4">
        <WorkflowTabSelector
          currentTab={tab}
          counts={tabCounts}
        />
      </div>

      <div className="rounded-xl border border-border bg-bg-elevated p-6">
        <WorkflowList
          workflows={tab === "active" ? activeWorkflows : oneTimeWorkflows}
        />
      </div>
    </section>
  );
}
