"use client";

import * as React from "react";
import Link from "next/link";

export interface FindingTableRow {
  id: string;
  title: string;
  accessType: string;
  status: string;
  target: string;
  createdAt: string;
}

const PAGE_SIZE = 25;

const statusColors: Record<string, string> = {
  open: "bg-severity-critical/10 text-severity-critical border-severity-critical/30",
  reviewed: "bg-brand-500/10 text-brand-400 dark:text-brand-300 border-brand-500/30",
  closed: "bg-bg-subtle text-fg-muted border-border/50",
  active: "bg-severity-high/10 text-severity-high border-severity-high/30",
};

const accessTypeColors: Record<string, string> = {
  ssh: "bg-blue-500/10 text-blue-400 border-blue-500/30",
  http: "bg-purple-500/10 text-purple-400 border-purple-500/30",
  database: "bg-orange-500/10 text-orange-400 border-orange-500/30",
  command: "bg-amber-500/10 text-amber-400 border-amber-500/30",
  other: "bg-bg-subtle text-fg-muted border-border/50",
};

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString();
}

export function FindingsTable({ rows }: { rows: FindingTableRow[] }) {
  const [query, setQuery] = React.useState("");
  const [status, setStatus] = React.useState("all");
  const [accessType, setAccessType] = React.useState("all");
  const [visible, setVisible] = React.useState(PAGE_SIZE);

  const statuses = React.useMemo(
    () => Array.from(new Set(rows.map((row) => row.status))).sort((a, b) => a.localeCompare(b)),
    [rows],
  );
  const accessTypes = React.useMemo(
    () => Array.from(new Set(rows.map((row) => row.accessType))).sort((a, b) => a.localeCompare(b)),
    [rows],
  );

  React.useEffect(() => {
    setVisible(PAGE_SIZE);
  }, [query, status, accessType]);

  const filtered = React.useMemo(() => {
    const needle = query.trim().toLowerCase();
    return rows.filter((row) => {
      if (status !== "all" && row.status !== status) return false;
      if (accessType !== "all" && row.accessType !== accessType) return false;
      if (!needle) return true;
      return (
        row.title.toLowerCase().includes(needle) ||
        row.target.toLowerCase().includes(needle)
      );
    });
  }, [rows, query, status, accessType]);

  const visibleRows = filtered.slice(0, visible);
  const hasFilters = query.length > 0 || status !== "all" || accessType !== "all";

  const reset = () => {
    setQuery("");
    setStatus("all");
    setAccessType("all");
  };

  return (
    <div>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:flex-wrap">
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search findings..."
          aria-label="Search findings"
          className="w-full rounded-md border border-border bg-bg-elevated px-3 py-2 text-sm font-mono text-fg placeholder:text-fg-muted focus:border-brand-500 focus:outline-none sm:max-w-xs"
        />
        <select
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          aria-label="Filter by status"
          className="rounded-md border border-border bg-bg-elevated px-3 py-2 text-sm font-mono text-fg focus:border-brand-500 focus:outline-none"
        >
          <option value="all">All statuses</option>
          {statuses.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
        <select
          value={accessType}
          onChange={(event) => setAccessType(event.target.value)}
          aria-label="Filter by access type"
          className="rounded-md border border-border bg-bg-elevated px-3 py-2 text-sm font-mono text-fg focus:border-brand-500 focus:outline-none"
        >
          <option value="all">All access types</option>
          {accessTypes.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
        <span className="text-xs font-mono text-fg-muted">
          {filtered.length} of {rows.length}
        </span>
        {hasFilters && (
          <button
            type="button"
            onClick={reset}
            className="text-xs font-mono text-brand-600 hover:underline dark:text-brand-400"
          >
            Reset
          </button>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="min-w-[600px] w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-bg/50">
              <th className="px-4 py-3 text-left text-xs font-mono font-bold text-fg-muted">Title</th>
              <th className="px-4 py-3 text-left text-xs font-mono font-bold text-fg-muted">Access Type</th>
              <th className="px-4 py-3 text-left text-xs font-mono font-bold text-fg-muted">Status</th>
              <th className="px-4 py-3 text-left text-xs font-mono font-bold text-fg-muted">Target</th>
              <th className="px-4 py-3 text-left text-xs font-mono font-bold text-fg-muted">Date</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-sm font-mono text-fg-muted">
                  No findings match your filters.
                </td>
              </tr>
            ) : (
              visibleRows.map((row) => (
                <tr key={row.id} className="border-b border-border/50 hover:bg-border/50 transition-colors">
                  <td className="px-4 py-3 font-mono text-fg truncate">
                    <Link
                      href={`/dashboard/findings/${row.id}`}
                      className="hover:text-brand-600 dark:hover:text-brand-400 block"
                    >
                      {row.title}
                    </Link>
                  </td>
                  <td className="px-4 py-3 font-mono text-fg-muted">
                    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-mono border ${accessTypeColors[row.accessType] || accessTypeColors.other}`}>
                      {row.accessType}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-mono border ${statusColors[row.status] || statusColors.open}`}>
                      {row.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono text-fg-muted truncate">{row.target}</td>
                  <td className="px-4 py-3 font-mono text-fg-muted whitespace-nowrap">
                    {formatDate(row.createdAt)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="mt-4 flex items-center justify-between gap-3">
        <span className="text-xs font-mono text-fg-muted">
          Showing {visibleRows.length} of {filtered.length}
        </span>
        {visible < filtered.length && (
          <button
            type="button"
            onClick={() => setVisible((count) => count + PAGE_SIZE)}
            className="rounded-md border border-border px-3 py-1.5 text-xs font-mono text-fg hover:border-brand-500/40 hover:text-brand-600 dark:hover:text-brand-400"
          >
            Load more
          </button>
        )}
      </div>
    </div>
  );
}
