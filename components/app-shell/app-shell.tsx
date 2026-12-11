"use client";

import { useState, useEffect, useRef, type ReactNode } from "react";
import { PanelLeftOpen } from "lucide-react";
import { Sidebar } from "./sidebar";
import { TopBar } from "./top-bar";
import { MobileNav } from "./mobile-nav";

interface AppShellUser {
  email: string;
  name: string | null;
  tier: string;
  role: string;
}

export interface AppShellProps {
  user: AppShellUser | null;
  children: ReactNode;
}

/* Keyboard shortcut to toggle sidebar pin state */
const SIDEBAR_PIN_SHORTCUT = "mod+k";

function isDesktop() {
  return typeof window !== "undefined" && window.matchMedia("(min-width: 768px)").matches;
}

export function AppShell({ user, children }: AppShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [isPinned, setIsPinned] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [hasFocus, setHasFocus] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  // Default to expanded on first mount (will be corrected by effect)
  const [mounted, setMounted] = useState(false);

  // Desktop only: sidebar auto-hide when unpinned
  const shouldAutoHide = !isPinned && !isExpanded && !menuOpen && !hasFocus && !isDragging;

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted) return;
    const mq = window.matchMedia("(min-width: 768px)");
    // On desktop, default to collapsed unless pinned
    if (mq.matches) {
      setIsExpanded(isPinned);
    } else {
      setIsExpanded(false); // mobile drawer handled by MobileNav
    }
    return () => {};
  }, [mounted, isPinned]);

  // Reveal sidebar on route change
  useEffect(() => {
    if (!mounted) return;
    if (!isDesktop()) return;
    setIsExpanded(true);
  }, []);

  // Keyboard shortcut: mod+k toggles pin
  useEffect(() => {
    if (!mounted) return;
    function handleKey(e: KeyboardEvent) {
      if (!isDesktop()) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsPinned((p) => !p);
      }
    }
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [mounted]);

  // Track focus inside sidebar (prevent auto-hide when focused)
  const onSidebarFocusIn = () => setHasFocus(true);
  const onSidebarFocusOut = () => setHasFocus(false);

  // Track drag start/end (prevent auto-hide during drag)
  const onDragStart = () => setIsDragging(true);
  const onDragEnd = () => setIsDragging(false);

  const togglePin = () => setIsPinned((p) => !p);

  const hotZoneRef = useRef<HTMLDivElement>(null);
  const sidebarContainerRef = useRef<HTMLDivElement>(null);

  // Hot zone hover: reveal sidebar when pointer enters left edge
  const onHotZoneEnter = () => {
    if (!mounted) return;
    if (!isDesktop()) return;
    if (isPinned) return;
    setIsExpanded(true);
  };

  const onHotZoneLeave = () => {
    if (!mounted) return;
    if (!isDesktop()) return;
    if (isPinned) return;
    if (!isExpanded) return;
    // Small delay to allow moving pointer from hot zone to sidebar
    setTimeout(() => {
      const rect = sidebarContainerRef.current?.getBoundingClientRect();
      const hotRect = hotZoneRef.current?.getBoundingClientRect();
      const isOverSidebar = rect && rect.width > 60;
      const isOverHotZone = hotRect && hotRect.width > 2;
      if (!isOverSidebar && !isOverHotZone) {
        setIsExpanded(false);
      }
    }, 150);
  };

  const onSidebarMouseEnter = () => {
    if (!mounted) return;
    if (!isDesktop()) return;
    if (isPinned) return;
    setIsExpanded(true);
  };

  const onSidebarMouseLeave = () => {
    if (!mounted) return;
    if (!isDesktop()) return;
    if (isPinned) return;
    setIsExpanded(false);
  };

  const isCollapsed = mounted && isDesktop() && !isExpanded;

  return (
    <div className="relative h-dvh overflow-hidden">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-50 focus:px-4 focus:py-2 focus:bg-brand-600 focus:text-white focus:rounded"
      >
        Skip to main content
      </a>

      {/* Visible reveal handle: tells the user the sidebar exists */}
      {mounted && isDesktop() && !isPinned && !isExpanded && (
        <button
          type="button"
          onClick={() => setIsExpanded(true)}
          onPointerEnter={onHotZoneEnter}
          className="pressable fixed left-0 top-1/2 z-40 hidden -translate-y-1/2 flex-col items-center justify-center gap-1 rounded-r-lg border border-l-0 border-border bg-bg-elevated/90 px-1.5 py-3 text-fg-muted shadow-lg backdrop-blur hover:border-brand-500/40 hover:text-brand-500 md:flex"
          aria-label="Open navigation sidebar"
          aria-controls="main-navigation"
          title="Open navigation"
        >
          <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
          <span className="font-mono text-[9px] tracking-[0.2em] [writing-mode:vertical-rl]">
            MENU
          </span>
        </button>
      )}

      {/* Hot zone: invisible left-edge strip for reveal on desktop */}
      {mounted && isDesktop() && !isPinned && (
        <div
          ref={hotZoneRef}
          className="fixed left-0 top-0 bottom-0 w-2 z-30"
          onPointerEnter={onHotZoneEnter}
          onPointerLeave={onHotZoneLeave}
          aria-hidden="true"
        />
      )}

      {/* Sidebar container: desktop only; hidden on mobile until drawer opens */}
      <div
        ref={sidebarContainerRef}
        className="fixed inset-y-0 left-0 z-40 hidden md:block"
        onPointerEnter={onSidebarMouseEnter}
        onPointerLeave={onSidebarMouseLeave}
        onFocus={onSidebarFocusIn}
        onBlur={onSidebarFocusOut}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
      >
        <Sidebar
          user={user}
          isCollapsed={isCollapsed}
          isPinned={isPinned}
          onTogglePin={togglePin}
        />
      </div>

      <div className="flex flex-col h-full min-w-0">
        <TopBar
          user={user}
          mobileOpen={mobileOpen}
          onToggleMenu={() => setMobileOpen(true)}
          onMenuOpenChange={setMenuOpen}
        />
        <main
          id="main"
          className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto w-full max-w-none px-4 md:px-6 lg:px-8 py-6"
        >
          {children}
        </main>
      </div>

      <MobileNav
        user={user}
        open={mobileOpen}
        onClose={() => setMobileOpen(false)}
      />
    </div>
  );
}
