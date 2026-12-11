"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { AgentChat } from "./agent-chat";
import { TerminalPanel, type AgentTerminalEvent } from "./terminal/terminal";
import type { TerminalLayout } from "./terminal/terminal-dock";

const LAYOUT_KEY = "mss-terminal-layout";
const TERMINALS_BASE = "/api/mss/terminals";
const MAX_FEED_CHARS = 120_000;

interface Terminal {
  id: string;
  title: string;
  status: "running" | "exited";
  createdAt: string;
  lastActivityAt: string;
  sessionId?: string | null;
}

interface AgentWorkspaceProps {
  initialSessionId?: string;
  focusApprovalId?: string;
}

export function AgentWorkspace({
  initialSessionId,
  focusApprovalId,
}: AgentWorkspaceProps = {}) {
  const [terminalOpen, setTerminalOpen] = useState(false);
  const [layout, setLayout] = useState<TerminalLayout>("side");
  const [isMobile, setIsMobile] = useState(false);
  const [terminals, setTerminals] = useState<Terminal[]>([]);
  const [activeTerminalId, setActiveTerminalId] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  // Agent mirror feed keyed by terminal id. A new terminal starts empty (the
  // backend prompt comes from its own stream) so it never replays old commands.
  const [feeds, setFeeds] = useState<Record<string, string>>({});
  const activeTerminalIdRef = useRef<string | null>(null);
  activeTerminalIdRef.current = activeTerminalId;

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(LAYOUT_KEY);
      if (saved === "side" || saved === "bottom") setLayout(saved);
    } catch {
      // ignore storage access errors
    }
  }, []);

  const changeLayout = (next: TerminalLayout) => {
    setLayout(next);
    try {
      window.localStorage.setItem(LAYOUT_KEY, next);
    } catch {
      // ignore storage access errors
    }
  };

  const fetchTerminals = useCallback(async () => {
    try {
      const res = await fetch(TERMINALS_BASE, { credentials: "include" });
      if (!res.ok) {
        setListError(`Failed to load terminals (${res.status})`);
        return;
      }
      const data = await res.json();
      setTerminals(Array.isArray(data.terminals) ? data.terminals : []);
      setListError(null);
      setActiveTerminalId((current) => current ?? data.terminals[0]?.id ?? null);
    } catch {
      setListError("Failed to load terminals.");
    }
  }, []);

  useEffect(() => {
    fetchTerminals();
  }, [fetchTerminals]);

  const handleCreate = useCallback(async () => {
    try {
      const res = await fetch(TERMINALS_BASE, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setListError(err.error || `Failed to create terminal (${res.status})`);
        return;
      }
      const data = await res.json();
      const created: Terminal = data.terminal;
      setTerminals((prev) => [...prev, created]);
      // Start this terminal with an empty mirror feed — never inherit history.
      setFeeds((prev) => ({ ...prev, [created.id]: "" }));
      setActiveTerminalId(created.id);
      setListError(null);
    } catch {
      setListError("Failed to create terminal.");
    }
  }, []);

  const handleDelete = useCallback(async (id: string) => {
    try {
      const res = await fetch(`${TERMINALS_BASE}/${encodeURIComponent(id)}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) {
        setListError(`Failed to delete terminal (${res.status})`);
        return;
      }
      setTerminals((prev) => prev.filter((t) => t.id !== id));
      setFeeds((prev) => {
        if (!(id in prev)) return prev;
        const next = { ...prev };
        delete next[id];
        return next;
      });
      setActiveTerminalId((cur) => (cur === id ? null : cur));
      setListError(null);
    } catch {
      setListError("Failed to delete terminal.");
    }
  }, []);

  const handleTerminalEvent = useCallback((event: AgentTerminalEvent) => {
    if (event.kind === "command") setTerminalOpen(true);
    // Only mirror into the terminal that is active right now. Commands that
    // arrive with no terminal are dropped rather than dumped into a later one.
    const targetId = activeTerminalIdRef.current;
    if (!targetId) return;
    const text =
      event.kind === "command"
        ? event.commands.map((command) => `\n$ ${command}\n`).join("")
        : `${event.isError ? "[error] " : ""}${event.output.trimEnd()}\n`;
    if (!text.trim()) return;
    setFeeds((prev) => ({
      ...prev,
      [targetId]: ((prev[targetId] ?? "") + text).slice(-MAX_FEED_CHARS),
    }));
  }, []);

  const effectiveLayout: TerminalLayout = isMobile ? "bottom" : layout;
  const activeFeed = activeTerminalId ? feeds[activeTerminalId] ?? "" : "";

  return (
    <div
      className={`flex min-h-[360px] w-full min-w-0 gap-3 ${
        terminalOpen && effectiveLayout === "side" ? "flex-row" : "flex-col"
      }`}
      style={{ height: "calc(100dvh - 12rem)" }}
    >
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto rounded-xl border border-border bg-bg-elevated/70">
        <AgentChat
          terminalOpen={terminalOpen}
          onToggleTerminal={() => setTerminalOpen((open) => !open)}
          onTerminalEvent={handleTerminalEvent}
          initialSessionId={initialSessionId}
          focusApprovalId={focusApprovalId}
        />
      </div>

      {terminalOpen && (
        <TerminalPanel
          terminals={terminals}
          activeTerminalId={activeTerminalId}
          layout={effectiveLayout}
          isMobile={isMobile}
          agentFeed={activeFeed}
          onLayoutChange={changeLayout}
          onCreate={handleCreate}
          onDelete={handleDelete}
          onSelect={(id) => {
            if (id === null) {
              setTerminalOpen(false);
              return;
            }
            setActiveTerminalId(id);
          }}
          sessionId={null}
        />
      )}
    </div>
  );
}
