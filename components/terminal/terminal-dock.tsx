"use client";

import { Columns2, Plus, Rows2, SquareTerminal, Trash2, X } from "lucide-react";

export type TerminalLayout = "side" | "bottom";

interface TerminalDockProps {
  layout: TerminalLayout;
  onLayoutChange: (layout: TerminalLayout) => void;
  isMobile: boolean;
  onClose: () => void;
  sessionId?: string | null;
}

/**
 * Terminal workspace shell.
 *
 * Layout contract:
 *  - desktop: user chooses "side by side" or "below"
 *  - mobile: always "below" (layout controls hidden)
 *
 * The live PTY/tmux service is not connected yet; this component renders an
 * honest read-only state and the final UI structure the backend will feed.
 */
export function TerminalDock({
  layout,
  onLayoutChange,
  isMobile,
  onClose,
  sessionId,
}: TerminalDockProps) {
  const side = layout === "side" && !isMobile;

  return (
    <section
      className={`dock-enter flex min-h-0 flex-col overflow-hidden rounded-xl border border-border bg-[#05070c] text-[#a7f3d0] shadow-[0_0_70px_-40px_var(--color-brand-500)] ${
        side ? "w-[420px] shrink-0 min-h-0" : "max-h-[45vh] min-h-[200px] w-full"
      }`}
      aria-label="Agent terminal"
    >
      {/* Dock header */}
      <header className="flex items-center gap-2 border-b border-white/10 bg-black/40 px-3 py-2">
        <SquareTerminal className="h-4 w-4 shrink-0 text-brand-400" aria-hidden="true" />
        <span className="shrink-0 font-mono text-[10px] uppercase tracking-[0.18em] text-white/50">
          Agent terminal
        </span>

        <div className="ml-2 flex min-w-0 items-center gap-1">
          <span className="inline-flex items-center gap-1.5 rounded border border-brand-400/30 bg-brand-500/10 px-2 py-0.5 font-mono text-[10px] text-brand-300">
            <span className="h-1.5 w-1.5 rounded-full bg-brand-400" aria-hidden="true" />
            term-1
          </span>
          <button
            type="button"
            disabled
            title="New terminal requires the terminal service (backend)"
            className="rounded p-1 text-white/30 disabled:cursor-not-allowed"
            aria-label="New terminal (unavailable)"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="ml-auto flex shrink-0 items-center gap-1">
          {!isMobile && (
            <div className="flex items-center rounded border border-white/10 bg-black/30 p-0.5" role="group" aria-label="Terminal layout">
              <button
                type="button"
                onClick={() => onLayoutChange("side")}
                aria-pressed={layout === "side"}
                title="Open side by side"
                className={`pressable inline-flex items-center gap-1 rounded px-2 py-1 font-mono text-[10px] ${
                  layout === "side"
                    ? "bg-brand-500/20 text-brand-300"
                    : "text-white/45 hover:bg-white/10 hover:text-white/80"
                }`}
              >
                <Columns2 className="h-3 w-3" aria-hidden="true" />
                Side
              </button>
              <button
                type="button"
                onClick={() => onLayoutChange("bottom")}
                aria-pressed={layout === "bottom"}
                title="Open below"
                className={`pressable inline-flex items-center gap-1 rounded px-2 py-1 font-mono text-[10px] ${
                  layout === "bottom"
                    ? "bg-brand-500/20 text-brand-300"
                    : "text-white/45 hover:bg-white/10 hover:text-white/80"
                }`}
              >
                <Rows2 className="h-3 w-3" aria-hidden="true" />
                Below
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={onClose}
            title="Close terminal"
            className="pressable rounded p-1.5 text-white/45 hover:bg-white/10 hover:text-white/80"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="sr-only">Close terminal</span>
          </button>
        </div>
      </header>

      {/* Terminal body */}
      <div className="min-h-0 flex-1 overflow-y-auto p-3 font-mono text-[12px] leading-relaxed">
        <p className="text-brand-300">
          $ mss-terminal --session {sessionId ? sessionId.slice(-8) : "chat"}
        </p>
        <p className="text-white/35">[terminal service: not connected]</p>
        <p className="mt-2 max-w-2xl text-white/65">
          This panel is wired for live agent shells. The backend PTY/tmux service
          is not deployed yet, so no live session can be attached or created.
        </p>
        <p className="mt-2 text-white/40">
          # Layout: {side ? "side by side" : "below"}
          {isMobile ? " (mobile forces below)" : ""}
        </p>
        <div className="mt-4 border-t border-white/10 pt-3">
          <p className="text-white/35">
            # Agent shell activity will stream here once the terminal API is connected.
          </p>
          <p className="text-white/35">
            # Read-only until then — no fake commands, no fabricated output.
          </p>
        </div>
        <p className="mt-3 flex items-center text-brand-300">
          $<span className="stream-caret ml-1" aria-hidden="true" />
        </p>
      </div>

      {/* Input row */}
      <div className="border-t border-white/10 p-2">
        <div className="flex items-center gap-2 rounded border border-white/10 bg-black/30 px-2 py-1.5">
          <span className="font-mono text-[11px] text-white/35">$</span>
          <input
            disabled
            placeholder="Manual input requires the terminal service"
            className="w-full bg-transparent font-mono text-[12px] text-white/50 outline-none placeholder:text-white/25"
            aria-label="Terminal input (disabled until terminal service is connected)"
          />
          <button
            type="button"
            disabled
            title="Delete terminal requires the terminal service (backend)"
            className="rounded p-1 text-white/25 disabled:cursor-not-allowed"
            aria-label="Delete terminal (unavailable)"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  );
}
