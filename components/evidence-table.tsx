"use client";

import * as React from "react";
import Link from "next/link";

export interface EvidenceTableRow {
  id: string;
  title: string;
  accessType: string;
  evidenceSummary: string;
  createdAt: string;
  assetTarget: string | null;
  url: string;
}

const PAGE_SIZE = 20;

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString();
}

export function EvidenceTable({ rows }: { rows: EvidenceTableRow[] }) {
  const [query, setQuery] = React.useState("");
  const [accessType, setAccessType] = React.useState("all");
  const [visible, setVisible] = React.useState(PAGE_SIZE);

  const accessTypes = React.useMemo(
    () => Array.from(new Set(rows.map((row) => row.accessType))).sort((a, b) => a.localeCompare(b)),
    [rows],
  );

  React.useEffect(() => {
    setVisible(PAGE_SIZE);
  }, [query, accessType]);

  const filtered = React.useMemo(() => {
    const needle = query.trim().toLowerCase();
    return rows.filter((row) => {
      if (accessType !== "all" && row.accessType !== accessType) return false;
      if (!needle) return true;
      return (
        row.title.toLowerCase().includes(needle) ||
        row.evidenceSummary.toLowerCase().includes(needle) ||
        (row.assetTarget ?? "").toLowerCase().includes(needle)
      );
    });
  }, [rows, query, accessType]);

  const visibleRows = filtered.slice(0, visible);
  const hasFilters = query.length > 0 || accessType !== "all";

  const reset = () => {
    setQuery("");
    setAccessType("all");
  };

  return (
    <div>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:flex-wrap">
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search evidence..."
          aria-label="Search evidence"
          className="w-full rounded-md border border-border bg-bg-elevated px-3 py-2 text-sm font-mono text-fg placeholder:text-fg-muted focus:border-brand-500 focus:outline-none sm:max-w-xs"
        />
        <select
          value={accessType}
          onChange={(event) => setAccessType(event.target.value)}
          aria-label="Filter by access type"
          className="rounded-md border border-border bg-bg-elevated px-3 py-2 text-sm font-mono text-fg focus:border-brand-500 focus:outline-none"
        >
          <option value="all">All access types</option>
          {accessTypes.map((type) => (
            <option key={type} value={type}>
              {type}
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

      {filtered.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border p-8 text-center">
          <p className="text-sm text-fg-muted">No evidence matches your filters.</p>
        </div>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="min-w-[700px] w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-bg/50">
                  <th className="px-4 py-3 text-left text-xs font-mono font-bold text-fg-muted">Finding</th>
                  <th className="px-4 py-3 text-left text-xs font-mono font-bold text-fg-muted">Evidence</th>
                  <th className="px-4 py-3 text-left text-xs font-mono font-bold text-fg-muted">Access</th>
                  <th className="px-4 py-3 text-left text-xs font-mono font-bold text-fg-muted">Asset</th>
                  <th className="px-4 py-3 text-left text-xs font-mono font-bold text-fg-muted">Date</th>
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((row) => (
                  <tr key={row.id} className="border-b border-border/50 hover:bg-border/50 transition-colors">
                    <td className="px-4 py-3 font-mono text-fg">
                      <Link
                        href={row.url}
                        className="hover:text-brand-600 dark:hover:text-brand-400"
                      >
                        {row.title}
                      </Link>
                    </td>
                    <td className="px-4 py-3 font-mono text-fg-muted max-w-md">
                      <span className="block truncate" title={row.evidenceSummary}>
                        {row.evidenceSummary}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-fg-muted">
                      <span className="inline-flex items-center rounded-full border border-border/50 bg-bg-subtle px-2 py-0.5 text-xs font-mono text-fg-muted">
                        {row.accessType}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-fg-muted truncate max-w-[14rem]">
                      {row.assetTarget || "—"}
                    </td>
                    <td className="px-4 py-3 font-mono text-fg-muted whitespace-nowrap">
                      {formatDate(row.createdAt)}
                    </td>
                  </tr>
                ))}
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
        </>
      )}
    </div>
  );
}
