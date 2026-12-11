import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { getSession, requirePasswordUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { AddAssetForm } from "@/components/add-asset-form";
import { AssetGroupsPanel } from "@/components/asset-groups-panel";
import { GroupSelector } from "@/components/group-selector";
import { DeleteAssetButton } from "@/components/delete-asset-button";
import { assetTestStatus } from "@/lib/assets/status";

export const metadata: Metadata = {
  title: "Assets — MainStreet Shield",
};

export const dynamic = "force-dynamic";

interface AssetRow {
  id: string;
  name: string;
  type: string;
  target: string;
  inScope: boolean;
  notes: string | null;
  groupId: string | null;
  group: { id: string; name: string } | null;
  createdAt: Date;
  status: "tested" | "untested";
  lastTestedAt: Date | null;
}

interface GroupRow {
  id: string;
  name: string;
  assetCount: number;
  reportDocuments: { id: string; groupId: string; groupName: string; title: string; content: string; version: number; createdAt: Date; updatedAt: Date }[];
}

export default async function AssetsPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  // S0-2: require password
  const pw = await requirePasswordUser(session);
  if (!pw.user) redirect("/login");
  if (pw.needPassword) redirect("/settings?need-password=1");

  const user = await db.user.findUnique({
    where: { id: session.userId },
    select: { id: true, email: true, tier: true, role: true },
  });

  if (!user) redirect("/login");

  const company = await db.company.findUnique({
    where: { userId: session.userId },
    include: {
      assets: {
        orderBy: { createdAt: "desc" },
        include: { group: true, agentFindings: { select: { createdAt: true, evidence: true }, orderBy: { createdAt: "desc" } } },
      },
      groups: {
        orderBy: { name: "asc" },
        include: {
          reportDocuments: {
            orderBy: { updatedAt: "desc" },
          },
        },
      },
    },
  });

  const assets: AssetRow[] = (company?.assets ?? []).map((a) => ({
    id: a.id,
    name: a.name,
    type: a.type,
    target: a.target,
    inScope: a.inScope,
    notes: a.notes,
    groupId: a.groupId,
    group: a.group ? { id: a.group.id, name: a.group.name } : null,
    createdAt: a.createdAt,
    status: assetTestStatus(a.agentFindings).status,
    lastTestedAt: assetTestStatus(a.agentFindings).lastTestedAt,
  }));
  const groups: GroupRow[] = (company?.groups ?? []).map((g) => ({
    id: g.id,
    name: g.name,
    assetCount: assets.filter((a) => a.groupId === g.id).length,
    reportDocuments: (g.reportDocuments ?? []).map((d) => ({
      id: d.id,
      groupId: d.groupId,
      groupName: g.name,
      title: d.title,
      content: d.content,
      version: d.version,
      createdAt: d.createdAt,
      updatedAt: d.updatedAt,
    })),
  }));
  const canManage = user.tier === "5" || user.role === "admin";
  const hasCompany = !!company;

  // Organize assets by group for display
  const ungrouped = assets.filter((a) => !a.groupId);

  return (
    <section className="py-8">
      <div className="mb-8">
        <Link href="/dashboard" className="text-xs font-mono text-fg-muted hover:text-brand-600 dark:hover:text-brand-400">
          ← Back to dashboard
        </Link>
          <h1 className="text-3xl font-display font-bold tracking-tight mt-2">Assets</h1>
          <p className="text-sm text-fg-muted mt-1">
            Inventory of all tracked targets — type, group, scope, tested/untested status.
          </p>

        {/* Filter links */}
        <div className="flex flex-wrap gap-2 mb-6">
          <Link
            href="/dashboard/assets"
            className="text-sm font-mono rounded px-3 py-1.5 transition-colors bg-bg-subtle text-fg-muted dark:bg-bg-subtle dark:text-fg-subtle hover:bg-brand-100 dark:hover:bg-brand-200"
          >
            All
          </Link>
          <Link
            href="/dashboard/assets?status=tested"
            className="text-sm font-mono rounded px-3 py-1.5 transition-colors bg-bg-subtle text-fg-muted dark:bg-bg-subtle dark:text-fg-subtle hover:bg-brand-100 dark:hover:bg-brand-200"
          >
            Tested
          </Link>
          <Link
            href="/dashboard/assets?status=untested"
            className="text-sm font-mono rounded px-3 py-1.5 transition-colors bg-bg-subtle text-fg-muted dark:bg-bg-subtle dark:text-fg-subtle hover:bg-brand-100 dark:hover:bg-brand-200"
          >
            Un tested
          </Link>
        </div>
        </div>

        {/* B-5: prompt to create a company first when none exists */}
        {!hasCompany && (
          <div className="rounded-xl border border-severity-critical/30 bg-severity-critical/10 p-6 mb-8">
            <h2 className="text-lg font-display font-bold text-severity-critical mb-2">
              Create your company first
            </h2>
            <p className="text-sm text-fg-muted mb-4">
              You don't have a company profile yet. Asset creation requires a
              company — create one to get started.
            </p>
            <Link
              href="/company"
              className="inline-block rounded bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-500"
            >
              Create Company
            </Link>
          </div>
        )}

        <AssetGroupsPanel groups={groups} canManage={canManage} />

        {/* Add asset form (manage tiers only) */}
        {canManage && hasCompany ? (
          <div className="rounded-xl border border-border bg-bg-elevated p-6 mb-8">
            <h2 className="text-lg font-display font-bold mb-4">Add Asset</h2>
            <AddAssetForm />
            <p className="mt-3 text-sm text-fg-muted">
              Monitored targets for security testing
            </p>
          </div>
        ) : null}

        {/* Assets list */}
        <div className="rounded-xl border border-border bg-bg-elevated p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-display font-bold">
              Assets ({assets.length})
            </h2>
            <span className="text-xs font-mono text-fg-muted uppercase tracking-wider">
              {user.tier}
            </span>
          </div>
          {assets.length === 0 ? (
            <div className="rounded-lg border border-border p-8 text-center">
              <p className="text-sm text-fg-muted">
                No assets defined yet. Add your first target above.
              </p>
            </div>
          ) : (
            <>
              {/* Ungrouped assets */}
              {ungrouped.length > 0 && (
                <div className="mb-6">
                  <h3 className="text-xs font-mono font-bold text-fg-muted uppercase mb-3">
                    Ungrouped ({ungrouped.length})
                  </h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm border-collapse">
                      <thead>
                        <tr className="border-b border-border">
                          <th className="px-4 py-3 text-xs font-mono text-fg-muted">
                            Target
                          </th>
                          <th className="px-4 py-3 text-xs font-mono text-fg-muted">
                            Type
                          </th>
                          <th className="px-4 py-3 text-xs font-mono text-fg-muted">
                            Name
                          </th>
                          <th className="px-4 py-3 text-xs font-mono text-fg-muted">
                            Group
                          </th>
                          <th className="px-4 py-3 text-xs font-mono text-fg-muted">
                            In Scope
                          </th>
                          <th className="px-4 py-3 text-xs font-mono text-fg-muted">
                            Created
                          </th>
                          {canManage ? (
                            <th className="px-4 py-3 text-xs font-mono text-fg-muted">
                              Actions
                            </th>
                          ) : null}
                        </tr>
                      </thead>
                      <tbody>
                        {ungrouped.map((a) => (
                          <tr
                            key={a.id}
                            className="border-b border-border/50 group-row"
                            data-asset-id={a.id}
                          >
                            <td className="px-4 py-3 font-mono text-fg truncate max-w-xs">
                              {a.target}
                            </td>
                            <td className="px-4 py-3 font-mono text-fg-muted">
                              {a.type}
                            </td>
                            <td className="px-4 py-3 font-mono text-fg-muted truncate max-w-xs">
                              {a.name || "—"}
                            </td>
                            <td className="px-4 py-3 font-mono text-fg-muted">
                              —
                            </td>
                            <td className="px-4 py-3 font-mono text-fg-muted">
                              {a.inScope ? "Yes" : "No"}
                            </td>
                            <td className="px-4 py-3 font-mono text-fg-muted">
                              {new Date(a.createdAt).toLocaleDateString()}
                            </td>
                            {canManage ? (
                              <td className="px-4 py-3">
                                <GroupSelector
                                  assetId={a.id}
                                  currentGroupId={null}
                                  groups={groups}
                                />
                                <DeleteAssetButton assetId={a.id} assetName={a.name} />
                              </td>
                            ) : null}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Grouped assets */}
              {groups.map((g) => {
                const groupAssets = assets.filter((a) => a.groupId === g.id);
                if (groupAssets.length === 0) return null;
                return (
                  <div key={g.id} className="mb-6">
                    <h3 className="text-xs font-mono font-bold text-fg-muted uppercase mb-3">
                      {g.name} ({groupAssets.length})
                    </h3>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm border-collapse">
                      <thead>
                        <tr className="border-b border-border">
                          <th className="px-4 py-3 text-xs font-mono text-fg-muted">
                            Target
                          </th>
                          <th className="px-4 py-3 text-xs font-mono text-fg-muted">
                            Type
                          </th>
                          <th className="px-4 py-3 text-xs font-mono text-fg-muted">
                            Name
                          </th>
                          <th className="px-4 py-3 text-xs font-mono text-fg-muted">
                            Group
                          </th>
                          <th className="px-4 py-3 text-xs font-mono text-fg-muted">
                            In Scope
                          </th>
                          <th className="px-4 py-3 text-xs font-mono text-fg-muted">
                            Created
                          </th>
<th className="px-4 py-3 text-xs font-mono text-fg-muted">
                            Status
                          </th>
                          <th className="px-4 py-3 text-xs font-mono text-fg-muted">
                            Last Tested
                          </th>
                          {canManage ? (
                            <th className="px-4 py-3 text-xs font-mono text-fg-muted">
                              Actions
                            </th>
                          ) : null}
                        </tr>
                      </thead>
                      <tbody>
                        {groupAssets.map((a) => (
                          <tr
                            key={a.id}
                            className="border-b border-border/50 group-row"
                            data-asset-id={a.id}
                          >
                            <td className="px-4 py-3 font-mono text-fg truncate max-w-xs">
                              {a.target}
                            </td>
                            <td className="px-4 py-3 font-mono text-fg-muted">
                              {a.type}
                            </td>
                            <td className="px-4 py-3 font-mono text-fg-muted truncate max-w-xs">
                              {a.name || "—"}
                            </td>
                            <td className="px-4 py-3 font-mono text-fg-muted">
                              {g.name}
                            </td>
                            <td className="px-4 py-3 font-mono text-fg-muted">
                              {a.inScope ? "Yes" : "No"}
                            </td>
<td className="px-4 py-3 font-mono text-fg-muted">
                              {a.status === "tested" ? "Tested" : "Untested"}
                            </td>
                            <td className="px-4 py-3 font-mono text-fg-muted">
                              {a.lastTestedAt ? new Date(a.lastTestedAt).toLocaleDateString() : '—'}
                            </td>
                            <td className="px-4 py-3 font-mono text-fg-muted">
                              {new Date(a.createdAt).toLocaleDateString()}
                            </td>
                            {canManage ? (
                              <td className="px-4 py-3">
                                <GroupSelector
                                  assetId={a.id}
                                  currentGroupId={g.id}
                                  groups={groups}
                                />
                                <DeleteAssetButton assetId={a.id} assetName={a.name} />
                              </td>
                            ) : null}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                    {/* Reports for this group */}
                    {g.reportDocuments.length > 0 && (
                      <div className="mt-4 rounded-lg border border-border bg-bg-elevated p-4">
                        <h4 className="text-xs font-mono font-bold text-fg-muted uppercase mb-3">
                          Reports ({g.reportDocuments.length})
                        </h4>
                        <div className="max-h-48 overflow-y-auto border border-border rounded p-2 space-y-2">
                          {g.reportDocuments.map((doc) => (
                            <div key={doc.id} className="flex items-start gap-2 px-2 py-1 rounded hover:bg-border/50 cursor-pointer group">
                              <Link href={`/dashboard/reports/${doc.id}`} className="text-sm font-mono text-brand-600 hover:text-brand-400 dark:hover:text-brand-400">
                                {doc.title}
                              </Link>
                              <div className="text-xs text-fg-muted flex-1">
                                <div className="font-mono">v{doc.version} • {new Date(doc.updatedAt).toLocaleDateString()}</div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </>
          )}
        </div>

        {!canManage && (
          <div className="mt-6 rounded-xl border border-severity-critical/30 bg-severity-critical/10 p-4">
            <p className="text-sm text-severity-critical font-mono">
              Tier {user.tier} — asset management requires Tier 5 or admin. You can view assets but cannot add or delete.
            </p>
          </div>
        )}
    </section>
  );
}

// B-6: GroupSelector client component lives in @/components/group-selector

