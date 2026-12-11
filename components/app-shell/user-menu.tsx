"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, Settings, LogOut, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

interface UserMenuProps {
  user: { email: string; name: string | null; tier: string; role: string } | null;
  onOpenChange?: (open: boolean) => void;
}

export function UserMenu({
  user,
  onOpenChange,
}: UserMenuProps) {
  const [open, setOpen] = React.useState(false);
  const containerRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    onOpenChange?.(open);
  }, [open, onOpenChange]);
  const pathname = usePathname();

  React.useEffect(() => {
    setOpen(false);
  }, [pathname]);

  React.useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, []);

  React.useEffect(() => {
    if (!open) return;
    const handlePointer = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointer);
    return () => document.removeEventListener("mousedown", handlePointer);
  }, [open]);

  const displayName = user?.name || user?.email || "User";

  return (
    <div ref={containerRef} className="relative inline-flex items-center gap-3">
      <Button
        variant="ghost"
        size="sm"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="hidden md:flex"
      >
        <Menu className="w-4 h-4" aria-hidden="true" />
      </Button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full z-50 mt-2 max-h-[calc(100vh-5rem)] w-56 overflow-y-auto rounded-md border border-border bg-bg-elevated p-1 shadow-lg"
          onClick={(e) => e.stopPropagation()}
        >
          {user && (
            <>
              <div className="flex items-start justify-between gap-2 px-3 py-2">
                <div className="min-w-0">
                  <div className="truncate text-xs font-medium text-fg">{displayName}</div>
                  <div className="truncate text-xs text-fg-muted">{user.email}</div>
                  <Badge variant="default" className="mt-1 text-xs font-mono">
                    Tier {user.tier}
                  </Badge>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close menu"
                  className="rounded-md p-1 text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <div className="h-px bg-border my-1" />
            </>
          )}
          <Link
            href="/settings"
            role="menuitem"
            className="flex items-center gap-3 px-3 py-2 text-sm text-fg hover:bg-surface-hover hover:text-fg transition-opacity duration-150"
          >
            <Settings className="w-4 h-4" aria-hidden="true" />
            Settings
          </Link>
          <form
            action="/api/auth/logout"
            method="post"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="submit"
              role="menuitem"
              className="flex w-full items-center gap-3 px-3 py-2 text-sm text-fg hover:bg-surface-hover hover:text-fg transition-opacity duration-150 text-left"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              Sign out
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
