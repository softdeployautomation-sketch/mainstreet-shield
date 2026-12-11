"use client";

import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { useCallback } from "react";

interface WorkflowTabSelectorProps {
  currentTab: "active" | "onetime";
  counts: { active: number; onetime: number };
}

export function WorkflowTabSelector({ currentTab, counts }: WorkflowTabSelectorProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const pathname = usePathname();

  const setTab = useCallback(
    (tab: "active" | "onetime") => {
      const params = new URLSearchParams(searchParams.toString());
      params.set("tab", tab);
      router.push(`${pathname}?${params.toString()}`);
    },
    [router, searchParams, pathname],
  );

  return (
    <div className="flex gap-1 rounded-xl border border-border bg-bg-elevated">
      <button
        onClick={() => setTab("active")}
        className={`px-4 py-2 text-sm font-medium rounded-tl-xl ${
          currentTab === "active"
            ? "bg-brand-600 text-white"
            : "text-fg-muted hover:text-fg"
        }`}
      >
        Active ({counts.active})
      </button>
      <button
        onClick={() => setTab("onetime")}
        className={`px-4 py-2 text-sm font-medium rounded-tr-xl ${
          currentTab === "onetime"
            ? "bg-brand-600 text-white"
            : "text-fg-muted hover:text-fg"
        }`}
      >
        One-time ({counts.onetime})
      </button>
    </div>
  );
}