"use client";

import * as React from "react";
import Link from "next/link";

export interface ReportTableRow {
  id: string;
  groupId: string;
  groupName: string | null;
  title: string;
  version: number;
  createdAt: string;
  updatedAt: string;
}

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString();
}

type SortOrder = "newest" | "oldest" | "title";

export function ReportsTable({ documents }: { documents: ReportTableRow[] }) {
  const [query, setQuery] = React.useState("");
  const [group, setGroup] = React.useState("all");
  const [sort, setSort] = React.useState<SortOrder>("newest");

  const groups = React.useMemo(
    () =>
      Array.from(
        new Set(
          documents
            .map((d) => d.groupName)
            .filter((name): name is string => Boolean(name)),
        ),
      ).sort((a, b) => a.localeCompare(b)),
    [documents],
  );

  const filtered = React.useMemo(() => {
    const needle = query.trim().toLowerCase();
    const rows = documents.filter((doc) => {
      if (group !== "all" && doc.groupName !== group) return false;
      if (!needle) return true;
      return (
        doc.title.toLowerCase().includes(needle) ||
        (doc.groupName ?? "").toLowerCase().includes(needle)
      );
    });

    return rows.sort((a, b) => {
      if (sort === "title") return a.title.localeCompare(b.title);
      const delta = new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime();
      return sort === "newest" ? -delta : delta;
    });
  }, [documents, group, query, sort]);

  const reset = () => {
    setQuery("");
    setGroup("all");
    setSort("newest");
  };

  if (documents.length === 0) {
    return (
      <div className="rounded-xl border border-border/50 bg-bg/50 p-8 text-center">
        <p className="text-sm text-fg-muted font-mono">No report documents yet.</p>
        <p className="text-xs text-fg-muted font-mono mt-2">
          Create your first report from an asset group scan.
        </p>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:flex-wrap">
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search reports..."
          aria-label="Search reports"
          className="w-full rounded-md border border-border bg-bg-elevated px-3 py-2 text-sm font-mono text-fg placeholder:text-fg-muted focus:border-brand-500 focus:outline-none sm:max-w-xs"
        />
        <select
          value={group}
          onChange={(event) => setGroup(event.target.value)}
          aria-label="Filter by group"
          className="rounded-md border border-border bg-bg-elevated px-3 py-2 text-sm font-mono text-fg focus:border-brand-500 focus:outline-none"
        >
          <option value="all">All groups</option>
          {groups.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
        <select
          value={sort}
          onChange={(event) => setSort(event.target.value as SortOrder)}
          aria-label="Sort reports"
          className="rounded-md border border-border bg-bg-elevated px-3 py-2 text-sm font-mono text-fg focus:border-brand-500 focus:outline-none"
        >
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
          <option value="title">Title A–Z</option>
        </select>
        <span className="text-xs font-mono text-fg-muted">
          {filtered.length} of {documents.length}
        </span>
        {(query || group !== "all" || sort !== "newest") && (
          <button
            type="button"
            onClick={reset}
            className="text-xs font-mono text-brand-600 hover:underline dark:text-brand-400"
          >
            Reset
          </button>
        )}
      </div>

      <div className="rounded-xl border border-border/50 bg-bg/50 overflow-x-auto">
        <table className="min-w-[700px] w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-border/50">
              <th className="px-4 py-3 text-xs font-mono text-fg-muted">Title</th>
              <th className="px-4 py-3 text-xs font-mono text-fg-muted">Group</th>
              <th className="px-4 py-3 text-xs font-mono text-fg-muted">Version</th>
              <th className="px-4 py-3 text-xs font-mono text-fg-muted">Created</th>
              <th className="px-4 py-3 text-xs font-mono text-fg-muted">Updated</th>
              <th className="px-4 py-3 text-xs font-mono text-fg-muted">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-sm font-mono text-fg-muted">
                  No reports match your filters.
                </td>
              </tr>
            ) : (
              filtered.map((doc) => (
                <tr
                  key={doc.id}
                  className="border-b border-border/50 hover:bg-bg/30 transition-colors"
                >
                  <td className="px-4 py-3 font-mono text-fg truncate">
                    <Link
                      href={`/dashboard/reports/${doc.id}`}
                      className="text-brand-600 dark:text-brand-400 hover:underline"
                    >
                      {doc.title}
                    </Link>
                  </td>
                  <td className="px-4 py-3 font-mono text-fg-muted">
                    {doc.groupName ?? "—"}
                  </td>
                  <td className="px-4 py-3 font-mono text-fg-muted">v{doc.version}</td>
                  <td className="px-4 py-3 font-mono text-fg-muted">
                    {formatDate(doc.createdAt)}
                  </td>
                  <td className="px-4 py-3 font-mono text-fg-muted">
                    {formatDate(doc.updatedAt)}
                  </td>
                  <td className="px-4 py-3 font-mono whitespace-nowrap">
                    <div className="flex items-center gap-3">
                      <Link
                        href={`/dashboard/reports/${doc.id}`}
                        className="text-xs text-severity-low hover:text-brand-300 underline"
                      >
                        Open
                      </Link>
                      <a
                        href={`/api/mss/agent/report-documents/${doc.id}/export?format=csv`}
                        download
                        className="text-xs text-fg-muted hover:text-brand-600 dark:hover:text-brand-400 underline"
                      >
                        CSV
                      </a>
                      <a
                        href={`/api/mss/agent/report-documents/${doc.id}/export?format=doc`}
                        download
                        className="text-xs text-fg-muted hover:text-brand-600 dark:hover:text-brand-400 underline"
                      >
                        DOC
                      </a>
                      <a
                        href={`/api/mss/agent/report-documents/${doc.id}/export?format=xlsx`}
                        download
                        className="text-xs text-fg-muted hover:text-brand-600 dark:hover:text-brand-400 underline"
                      >
                        XLSX
                      </a>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
