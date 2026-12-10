"use client";

import { useCallback, useEffect, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";

const MIN_REFRESH_MS = 4_000;
const AUTO_REFRESH_MS = 45_000;

export function DashboardRefresh() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const lastRefreshRef = useRef(0);

  const refresh = useCallback(() => {
    const now = Date.now();
    if (now - lastRefreshRef.current < MIN_REFRESH_MS) return;
    lastRefreshRef.current = now;
    startTransition(() => router.refresh());
  }, [router]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    const onFocus = () => refresh();
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, AUTO_REFRESH_MS);

    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onFocus);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onFocus);
      window.clearInterval(interval);
    };
  }, [refresh]);

  return (
    <button
      type="button"
      onClick={refresh}
      disabled={pending}
      className="pressable inline-flex items-center gap-2 rounded-md border border-border bg-bg-elevated px-3 py-2 text-xs font-mono text-fg-muted hover:border-brand-500/40 hover:text-fg disabled:opacity-60"
      title="Refresh dashboard data"
    >
      <RefreshCw className={`h-3.5 w-3.5 ${pending ? "animate-spin" : ""}`} aria-hidden="true" />
      {pending ? "Refreshing" : "Refresh"}
    </button>
  );
}
