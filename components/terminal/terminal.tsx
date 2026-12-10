"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { Columns2, Plus, Rows2, Trash2, X } from "lucide-react";
import "@xterm/xterm/css/xterm.css";

type TermStatus = "connecting" | "connected" | "exited" | "error";

export type AgentTerminalEvent =
  | { kind: "command"; commands: string[] }
  | { kind: "output"; toolName?: string; output: string; isError?: boolean };

interface TerminalItem {
  id: string;
  title: string;
  status: "running" | "exited";
}

interface TerminalPanelProps {
  terminals: TerminalItem[];
  activeTerminalId: string | null;
  layout: "side" | "bottom";
  isMobile?: boolean;
  agentFeed?: string;
  onLayoutChange: (layout: "side" | "bottom") => void;
  onCreate: (sessionId?: string | null) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onSelect: (id: string | null) => void;
  sessionId?: string | null;
}

const THEME = {
  background: "#05070c",
  foreground: "#a7f3d0",
  cursor: "#34d399",
  cursorAccent: "#05070c",
  selectionBackground: "#134e4a",
  black: "#0b1018",
  red: "#f87171",
  green: "#4ade80",
  yellow: "#facc15",
  blue: "#60a5fa",
  magenta: "#e879f9",
  cyan: "#22d3ee",
  white: "#e2e8f0",
  brightBlack: "#64748b",
  brightRed: "#fca5a5",
  brightGreen: "#86efac",
  brightYellow: "#fde68a",
  brightBlue: "#93c5fd",
  brightMagenta: "#f0abfc",
  brightCyan: "#67e8f9",
  brightWhite: "#f8fafc",
};

function TerminalTab({
  id,
  title,
  agentFeed = "",
}: {
  id: string;
  title: string;
  agentFeed?: string;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const esRef = useRef<EventSource | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const disposedRef = useRef(false);
  const statusRef = useRef<TermStatus>("connecting");
  const attemptRef = useRef(0);
  const reconnectRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resizeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const feedRef = useRef("");
  const agentFeedRef = useRef(agentFeed);
  agentFeedRef.current = agentFeed;

  const [status, setStatus] = useState<TermStatus>("connecting");
  const [error, setError] = useState<string | null>(null);

  const updateStatus = useCallback((next: TermStatus) => {
    statusRef.current = next;
    setStatus(next);
  }, []);

  const pushSize = useCallback(() => {
    const term = termRef.current;
    if (!term) return;
    if (resizeTimerRef.current) clearTimeout(resizeTimerRef.current);
    resizeTimerRef.current = setTimeout(() => {
      fetch(`/api/mss/terminals/${encodeURIComponent(id)}/resize`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cols: term.cols, rows: term.rows }),
      }).catch(() => {
        // Resize is display-only for the line-oriented backend.
      });
    }, 120);
  }, [id]);

  const syncSize = useCallback(() => {
    const term = termRef.current;
    const fit = fitRef.current;
    if (!term || !fit) return;
    try {
      fit.fit();
      pushSize();
    } catch {
      // hidden or zero-size container
    }
  }, [pushSize]);

  const openStream = useCallback(() => {
    if (disposedRef.current || esRef.current) return;
    const es = new EventSource(
      `/api/mss/terminals/${encodeURIComponent(id)}/stream`,
      { withCredentials: true },
    );
    esRef.current = es;

    es.onopen = () => {
      attemptRef.current = 0;
      updateStatus("connected");
      setError(null);
    };

    es.addEventListener("output", (event) => {
      try {
        const payload = JSON.parse((event as MessageEvent).data);
        const chunk = payload?.data?.chunk ?? payload?.chunk;
        if (typeof chunk === "string" && chunk) termRef.current?.write(chunk);
      } catch {
        // skip malformed frames
      }
    });

    es.addEventListener("exit", () => {
      updateStatus("exited");
      es.close();
      esRef.current = null;
      termRef.current?.write("\r\n[session ended]\r\n");
    });

    es.onerror = () => {
      if (esRef.current !== es) return;
      es.close();
      esRef.current = null;
      if (disposedRef.current || statusRef.current === "exited") return;
      updateStatus("error");
      if (attemptRef.current >= 5) {
        setError("Terminal stream disconnected. Reload to reconnect.");
        return;
      }
      const delay = Math.min(1000 * 2 ** attemptRef.current, 8000);
      attemptRef.current += 1;
      reconnectRef.current = setTimeout(openStream, delay);
    };
  }, [id, updateStatus]);

  const connect = useCallback(() => {
    const host = hostRef.current;
    if (!host || termRef.current || disposedRef.current) return;

    const term = new Terminal({
      cursorBlink: true,
      fontSize: 12,
      fontFamily:
        'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace',
      theme: THEME,
      scrollback: 2000,
      convertEol: false,
      allowProposedApi: true,
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    termRef.current = term;
    fitRef.current = fit;

    term.open(host);
    syncSize();
    term.focus();

    const feed = agentFeedRef.current;
    if (feed) {
      term.write(feed);
      feedRef.current = feed;
    }

    openStream();
  }, [openStream, syncSize]);

  useEffect(() => {
    disposedRef.current = false;
    connect();
    return () => {
      disposedRef.current = true;
      if (reconnectRef.current) clearTimeout(reconnectRef.current);
      if (resizeTimerRef.current) clearTimeout(resizeTimerRef.current);
      esRef.current?.close();
      esRef.current = null;
      termRef.current?.dispose();
      termRef.current = null;
      fitRef.current = null;
    };
  }, [connect]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const observer = new ResizeObserver(() => syncSize());
    observer.observe(host);
    window.addEventListener("resize", syncSize);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", syncSize);
    };
  }, [syncSize]);

  useEffect(() => {
    const term = termRef.current;
    if (!term) return;
    const previous = feedRef.current;
    if (agentFeed === previous) return;
    if (agentFeed.startsWith(previous)) {
      term.write(agentFeed.slice(previous.length));
    } else if (agentFeed) {
      term.write(`\r\n${agentFeed}`);
    }
    feedRef.current = agentFeed;
  }, [agentFeed]);

  const sendInput = useCallback(async (data: string) => {
    if (!data.trim()) return;
    setError(null);
    try {
      const res = await fetch(
        `/api/mss/terminals/${encodeURIComponent(id)}/input`,
        {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ data }),
        },
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setError(body.error || `Input failed (${res.status})`);
      }
    } catch {
      setError("Failed to send input.");
    }
  }, [id]);

  const runInput = useCallback(() => {
    const value = inputRef.current?.value ?? "";
    if (!value.trim()) return;
    if (inputRef.current) inputRef.current.value = "";
    void sendInput(value);
    inputRef.current?.focus();
  }, [sendInput]);

  const handleKey = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      runInput();
    }
  };

  return (
    <section
      className="flex min-h-0 flex-1 flex-col bg-[#05070c] text-[#a7f3d0] outline-none"
      aria-label={`Terminal ${title}`}
    >
      <div
        ref={hostRef}
        className="min-h-0 flex-1 overflow-hidden p-2"
        role="log"
        aria-live="polite"
        aria-label={`Terminal ${title} output`}
      />
      <div className="flex items-center gap-2 border-t border-white/10 px-2 py-1.5">
        <span
          className={`h-2 w-2 shrink-0 rounded-full ${
            status === "connected"
              ? "bg-emerald-400"
              : status === "connecting"
                ? "bg-amber-400"
                : "bg-rose-500"
          }`}
          aria-hidden="true"
        />
        <input
          ref={inputRef}
          disabled={status !== "connected"}
          placeholder={
            status === "connected"
              ? "Type a command and press Enter"
              : status === "connecting"
                ? "Connecting…"
                : "Terminal not connected"
          }
          onKeyDown={handleKey}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          className="min-w-0 flex-1 bg-transparent font-mono text-xs text-white/80 outline-none placeholder:text-white/25"
          aria-label="Terminal command input"
        />
        <button
          type="button"
          onClick={runInput}
          disabled={status !== "connected"}
          className="pressable shrink-0 rounded border border-white/10 bg-white/5 px-2 py-1 text-[10px] font-mono uppercase tracking-wider text-white/60 hover:text-white disabled:opacity-40"
        >
          Run
        </button>
      </div>
      {error && (
        <p className="border-t border-rose-500/20 bg-rose-500/10 px-2 py-1 text-[10px] text-rose-300" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

export function TerminalPanel(props: TerminalPanelProps) {
  const {
    terminals,
    activeTerminalId,
    layout,
    isMobile = false,
    agentFeed = "",
    onLayoutChange,
    onCreate,
    onDelete,
    onSelect,
    sessionId,
  } = props;

  const [creating, setCreating] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const handleCreate = async () => {
    setCreating(true);
    setDeleteError(null);
    try {
      await onCreate(sessionId ?? null);
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (id: string) => {
    setDeleteError(null);
    try {
      await onDelete(id);
    } catch {
      setDeleteError("Failed to delete terminal.");
    }
  };

  const activeTerminal = terminals.find((t) => t.id === activeTerminalId) ?? null;
  const sizing =
    layout === "side"
      ? "w-full md:w-[380px] xl:w-[430px] md:shrink-0"
      : "h-[45%] min-h-[220px] w-full";

  return (
    <section
      className={`flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-[#05070c] text-[#a7f3d0] ${sizing}`}
    >
      <header className="flex shrink-0 items-center gap-1 border-b border-white/10 bg-black/40 px-2 py-1.5">
        <span className="shrink-0 font-mono text-[10px] uppercase tracking-[0.18em] text-white/50">
          Agent terminal
        </span>
        <div className="ml-auto flex shrink-0 items-center gap-1">
          <button
            type="button"
            disabled={creating}
            onClick={handleCreate}
            title={creating ? "Creating…" : "New terminal"}
            aria-label="New terminal"
            className="pressable inline-flex items-center gap-1 rounded border border-white/10 bg-black/30 px-2 py-1 text-[10px] disabled:opacity-50"
          >
            <Plus className="h-3 w-3" aria-hidden="true" />
          </button>
          {activeTerminal && (
            <button
              type="button"
              onClick={() => handleDelete(activeTerminal.id)}
              title="Delete terminal"
              aria-label={`Delete terminal ${activeTerminal.title}`}
              className="pressable inline-flex items-center gap-1 rounded border border-white/10 bg-black/30 px-2 py-1 text-[10px] text-rose-200/80 hover:text-rose-200"
            >
              <Trash2 className="h-3 w-3" aria-hidden="true" />
            </button>
          )}
          {!isMobile && (
            <div
              className="flex items-center rounded border border-white/10 bg-black/30 p-0.5"
              role="group"
              aria-label="Terminal layout"
            >
              <button
                type="button"
                onClick={() => onLayoutChange("side")}
                aria-pressed={layout === "side"}
                title="Open side by side"
                aria-label="Open side by side"
                className={`pressable inline-flex items-center gap-1 rounded px-2 py-1 text-[10px] ${
                  layout === "side"
                    ? "bg-brand-500/20 text-brand-300"
                    : "text-white/45 hover:bg-white/10 hover:text-white/80"
                }`}
              >
                <Columns2 className="h-3 w-3" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onLayoutChange("bottom")}
                aria-pressed={layout === "bottom"}
                title="Open below"
                aria-label="Open below"
                className={`pressable inline-flex items-center gap-1 rounded px-2 py-1 text-[10px] ${
                  layout === "bottom"
                    ? "bg-brand-500/20 text-brand-300"
                    : "text-white/45 hover:bg-white/10 hover:text-white/80"
                }`}
              >
                <Rows2 className="h-3 w-3" aria-hidden="true" />
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={() => onSelect(null)}
            title="Close terminal panel"
            aria-label="Close terminal panel"
            className="pressable rounded p-1 text-white/40 hover:text-white"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </header>

      <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-white/10 bg-black/20 px-1">
        {terminals.map((terminal) => (
          <button
            key={terminal.id}
            type="button"
            onClick={() => onSelect(terminal.id)}
            aria-pressed={activeTerminalId === terminal.id}
            className={`shrink-0 border-b-2 px-3 py-1.5 font-mono text-[10px] ${
              activeTerminalId === terminal.id
                ? "border-brand-400 bg-brand-500/10 text-brand-300"
                : "border-transparent text-white/40 hover:bg-white/5 hover:text-white"
            }`}
          >
            {terminal.title}
            {terminal.status === "exited" ? " (exited)" : ""}
          </button>
        ))}
        {terminals.length === 0 && (
          <span className="px-2 py-1.5 font-mono text-[10px] text-white/30">
            No sessions
          </span>
        )}
      </div>

      {deleteError && (
        <p className="border-b border-rose-500/20 bg-rose-500/10 px-2 py-1 text-[10px] text-rose-300" role="alert">
          {deleteError}
        </p>
      )}

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {activeTerminalId ? (
          <TerminalTab
            key={activeTerminalId}
            id={activeTerminalId}
            title={activeTerminal?.title ?? ""}
            agentFeed={agentFeed}
          />
        ) : (
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 p-4 text-center font-mono text-xs text-white/40">
            <p>Agent commands appear here as they run.</p>
            <button
              type="button"
              onClick={handleCreate}
              disabled={creating}
              className="pressable rounded border border-white/10 bg-white/5 px-3 py-1.5 text-[11px] text-white/70 hover:text-white disabled:opacity-50"
            >
              {creating ? "Starting…" : "Start a terminal"}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
