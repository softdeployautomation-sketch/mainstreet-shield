"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LogOut,
  Lock,
  ShieldHalf,
  Pin,
  PinOff,
} from "lucide-react";
import { NAV_ITEMS } from "./nav-config";

interface SidebarProps {
  user: { email: string; name: string | null; tier: string; role: string } | null;
  isCollapsed: boolean;
  isPinned: boolean;
  onTogglePin: () => void;
}

export function Sidebar({
  user,
  isCollapsed,
  isPinned,
  onTogglePin,
}: SidebarProps) {
  const pathname = usePathname();
  const userTier = user?.tier ?? "";

  const isActive = (item: (typeof NAV_ITEMS)[number]) => {
    if (item.disabled) return false;
    if (item.minTier && userTier < item.minTier) return false;
    return pathname === item.href || pathname.startsWith(item.href + "/");
  };

  const hasMinTier = (item: (typeof NAV_ITEMS)[number]) => {
    if (!item.minTier) return true;
    return userTier >= item.minTier;
  };

  return (
    <aside
      id="main-navigation"
      className={`fixed inset-y-0 left-0 z-40 flex flex-col overflow-hidden border-border bg-bg transition-all duration-300 ease-in-out ${
        isCollapsed ? "w-0 border-r-0" : "w-60 border-r"
      }`}
      aria-label="Main navigation"
      aria-hidden={isCollapsed || undefined}
    >
      <div className={`flex h-full flex-col ${isCollapsed ? "invisible" : "visible"}`}>
        <div className="flex items-center justify-between p-3 border-b border-border bg-bg/80 backdrop-blur-sm">
          <Link
            href="/dashboard"
            className={`flex items-center gap-2 ${
              isCollapsed ? "justify-center w-full" : "flex"
            }`}
            title="MainStreet Shield"
          >
            <ShieldHalf className="w-5 h-5" aria-hidden="true" />
            {!isCollapsed && (
              <div className="flex flex-col min-w-0">
                <span className="text-[10px] uppercase tracking-widest text-fg-muted truncate">
                  PURPLE TEAM
                </span>
                <span className="text-xs font-bold text-fg truncate">MainStreet Shield</span>
              </div>
            )}
          </Link>

          <button
            type="button"
            onClick={onTogglePin}
            aria-label={isPinned ? "Unpin sidebar" : "Pin sidebar"}
            aria-pressed={isPinned}
            title={isPinned ? "Unpin sidebar" : "Pin sidebar"}
            className={`rounded-md p-1.5 transition-all duration-200 ${
              isPinned
                ? "text-brand-500 bg-brand-500/10"
                : "text-fg-muted hover:bg-surface-hover hover:text-fg"
            }`}
          >
            {isPinned ? (
              <PinOff className={isCollapsed ? "w-3 h-3" : "w-4 h-4"} aria-hidden="true" />
            ) : (
              <Pin className={isCollapsed ? "w-3 h-3" : "w-4 h-4"} aria-hidden="true" />
            )}
            <span className="sr-only">
              {isPinned ? "Unpin sidebar (⌘K)" : "Pin sidebar (⌘K)"}
            </span>
          </button>
        </div>
        <nav className="flex-1 overflow-y-auto p-2 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isActive(item);
            const locked = !hasMinTier(item);
            const blocked = Boolean(item.disabled) || locked;

            return (
              <Link
                key={item.href + item.label}
                href={item.href}
                aria-current={active ? "page" : undefined}
                aria-disabled={blocked || undefined}
                onClick={(e) => {
                  if (blocked) e.preventDefault();
                }}
                className={`pressable flex items-center gap-3 rounded-md px-3 py-2 text-sm font-mono ${
                  active
                    ? "mss-nav-active bg-brand-500/10 text-brand-600 dark:text-brand-300 border border-brand-500/25"
                    : blocked
                      ? "text-fg-muted/50 cursor-not-allowed"
                      : "text-fg-muted hover:text-fg hover:bg-surface-hover"
                } ${isCollapsed ? "justify-center px-2" : ""}`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                {!isCollapsed && (
                  <>
                    {item.label}
                    {item.badge && (
                      <span className="ml-auto shrink-0 rounded border border-brand-500/25 bg-brand-500/10 px-1.5 py-0.5 text-[10px] font-mono text-brand-700 dark:text-brand-300">
                        {item.badge}
                      </span>
                    )}
                    {locked && (
                      <span className="ml-auto shrink-0" aria-label="Locked">
                        <Lock className="w-3 h-3" aria-hidden="true" />
                      </span>
                    )}
                  </>
                )}
              </Link>
            );
          })}
        </nav>
        <div className="p-2 border-t border-border">
          <form action="/api/auth/logout" method="post">
            <button
              type="submit"
              className={`pressable flex items-center gap-3 rounded-md px-3 py-2 text-sm font-mono text-fg-muted hover:text-fg hover:bg-surface-hover ${
                isCollapsed ? "justify-center px-2" : ""
              }`}
            >
              <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
              {!isCollapsed && "Sign out"}
            </button>
          </form>
          {!isCollapsed && user?.email && (
            <div className="mt-3 px-3 text-xs text-fg-muted truncate">
              {user.email}
            </div>
          )}
          {!isCollapsed && user?.tier && (
            <div className="mt-1 px-3 text-xs font-mono text-brand-500">
              Tier {user.tier}
            </div>
          )}
        </div>

        {/* Collapsed-state hint */}
        {isCollapsed && (
          <div className="mt-auto p-2 text-[10px] uppercase tracking-widest text-fg-muted/60 text-center">
            {isPinned ? "pinned" : "hover to expand"}
          </div>
        )}
      </div>
    </aside>
  );
}
