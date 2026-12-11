"use client";

import { useCallback, useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { SheetContent, SheetOverlay } from "@/components/ui/sheet";

interface NotificationItem {
  id: string;
  type: string;
  status: string;
  subject: string | null;
  body: string | null;
  metadata: unknown;
  createdAt: string;
}

type NotificationMetadata = {
  deepLink?: string;
  action?: string;
  risk?: string;
  sessionId?: string;
  recordType?: string;
  recordId?: string;
  [key: string]: unknown;
};

const POLL_MS = 30_000;

export function NotificationsBell() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [loading, setLoading] = useState(false);

  const fetchNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/notifications?status=pending", {
        credentials: "include",
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = await res.json().catch(() => ({}));
      setItems(Array.isArray(data.items) ? data.items : []);
      setPendingCount(typeof data.pendingCount === "number" ? data.pendingCount : 0);
    } catch {
      // swallow — badge stays at last known value
    } finally {
      setLoading(false);
    }
  }, []);

  // Initial load + poll every ~30s
  useEffect(() => {
    fetchNotifications();
    const timer = setInterval(fetchNotifications, POLL_MS);
    return () => clearInterval(timer);
  }, [fetchNotifications]);

  // Refresh on window focus
  useEffect(() => {
    const onFocus = () => fetchNotifications();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [fetchNotifications]);

  const relativeTime = (dateString: string): string => {
    const now = Date.now();
    const then = new Date(dateString).getTime();
    if (Number.isNaN(then)) return "";
    const diffSec = Math.floor((now - then) / 1000);
    if (diffSec < 60) return "just now";
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHours = Math.floor(diffMin / 60);
    if (diffHours < 24) return `${diffHours}h ago`;
    const diffDays = Math.floor(diffHours / 24);
    return `${diffDays}d ago`;
  };

  const handleRead = async (id: string) => {
    await fetch(`/api/notifications/${encodeURIComponent(id)}/read`, {
      method: "POST",
      credentials: "include",
    });
    setItems((prev) => prev.filter((i) => i.id !== id));
    setPendingCount((c) => Math.max(0, c - 1));
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="relative p-1.5"
        aria-label={
          pendingCount > 0
            ? `${pendingCount} pending notifications`
            : "Notifications"
        }
      >
        <Bell className="w-5 h-5" aria-hidden="true" />
        {pendingCount > 0 && (
          <Badge
            variant="accent"
            className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-bold"
          >
            {pendingCount > 9 ? "9+" : pendingCount}
          </Badge>
        )}
      </button>
      {open && <SheetOverlay onOpenChange={setOpen} />}
      <SheetContent
        open={open}
        onOpenChange={setOpen}
        title="Notifications"
        className="p-0 max-w-[420px]"
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-border">
          <span className="text-xs font-mono font-bold text-fg-muted">Pending approvals</span>
          {loading && <span className="text-xs text-fg-muted">Updating…</span>}
        </div>
        <div className="max-h-[440px] overflow-y-auto p-2">
          {items.length === 0 ? (
            <div className="p-4 text-center">
              <p className="text-xs text-fg-muted">No pending items.</p>
            </div>
          ) : (
            items.map((item) => {
              const meta = (item.metadata ?? {}) as NotificationMetadata;
              const deepLink = meta.deepLink;
              return (
                <div
                  key={item.id}
                  className="border border-border rounded-lg p-3 mb-2 bg-bg last:mb-0"
                >
                  <div className="flex justify-between items-start mb-1">
                    <span className="text-xs font-mono text-fg">
                      {item.subject || "Notification"}
                    </span>
                    <span className="text-[10px] font-mono text-fg-muted">
                      {relativeTime(item.createdAt)}
                    </span>
                  </div>
                  <div className="text-xs text-fg-muted mb-2 break-words">
                    {meta.action || item.type}
                  </div>
                  {deepLink ? (
                    <a
                      href={deepLink}
                      className="text-xs font-mono text-brand-600 hover:underline dark:text-brand-400"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Review →
                    </a>
                  ) : (
                    <span className="text-xs text-fg-muted">No review link</span>
                  )}
                  <button
                    onClick={() => {
                      void handleRead(item.id);
                      setOpen(false);
                    }}
                    className="mt-2 text-xs font-mono text-fg-muted hover:text-fg underline-offset-4 hover:underline"
                  >
                    Mark read
                  </button>
                </div>
              );
            })
          )}
        </div>
        <div className="p-3 border-t border-border">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              void fetchNotifications();
              setOpen(false);
            }}
            disabled={loading}
            className="w-full"
          >
            {loading ? "Refreshing…" : "Refresh"}
          </Button>
        </div>
      </SheetContent>
    </>
  );
}
