"use client";

import * as React from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Button } from "../ui/button";

interface ToolCardProps {
  toolName: string;
  input?: unknown;
  output?: unknown;
  isError?: boolean;
  defaultOpen?: boolean;
}

// Cap what we render for very large tool payloads (some outputs are megabytes).
const MAX_RENDER_CHARS = 30_000;

interface RenderedValue {
  text: string;
  truncated: boolean;
}

function renderValue(data: unknown): RenderedValue {
  if (data === undefined || data === null) {
    return { text: "—", truncated: false };
  }
  let text: string;
  try {
    text = JSON.stringify(data, null, 2);
  } catch {
    text = String(data ?? "");
  }
  if (text.length > MAX_RENDER_CHARS) {
    const removed = text.length - MAX_RENDER_CHARS;
    return {
      text: `${text.slice(0, MAX_RENDER_CHARS)}\n… [truncated ${removed.toLocaleString()} characters]`,
      truncated: true,
    };
  }
  return { text, truncated: false };
}

export const ToolCard = React.memo(function ToolCard({
  toolName,
  input,
  output,
  isError,
  defaultOpen = false,
}: ToolCardProps) {
  const [open, setOpen] = React.useState(defaultOpen);

  // Only stringify (and cap) while the card is open. Collapsed cards do no
  // work even when the tool output is very large.
  const arg = React.useMemo(
    () => (open ? renderValue(input) : null),
    [open, input],
  );
  const outputView = React.useMemo(
    () => (open ? renderValue(output) : null),
    [open, output],
  );

  const argText = arg?.text ?? "";
  const outputText = outputView?.text ?? "";
  const truncated = Boolean(arg?.truncated || outputView?.truncated);

  return (
    <div className="rounded border border-border bg-bg-elevated my-3 overflow-hidden">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex items-center justify-between w-full px-3 py-2 text-left bg-transparent hover:bg-surface-hover focus-visible:outline-none"
        aria-expanded={open}
        aria-label={`Toggle ${toolName} details`}
      >
        <div className="flex items-center gap-2 text-sm font-medium text-fg">
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              isError ? "bg-severity-critical" : "bg-severity-low"
            }`}
            aria-hidden="true"
          />
          {toolName}
        </div>
        {open ? (
          <ChevronDown className="w-4 h-4 text-fg-muted" />
        ) : (
          <ChevronRight className="w-4 h-4 text-fg-muted" />
        )}
      </button>
      {open && (
        <div className="border-t border-border p-3 space-y-2">
          <div className="flex gap-4">
            <div className="flex-1">
              <div className="text-xs font-medium text-fg-muted uppercase tracking-wider mb-1">
                Input
              </div>
              <pre className="rounded bg-bg-muted p-2 text-xs font-mono text-fg overflow-x-auto max-h-48">
                {argText}
              </pre>
            </div>
            <div className="flex-1">
              <div className="text-xs font-medium text-fg-muted uppercase tracking-wider mb-1">
                Output
              </div>
              <pre className="rounded bg-bg-muted p-2 text-xs font-mono text-fg overflow-x-auto max-h-48">
                {outputText}
              </pre>
            </div>
          </div>
          {truncated && (
            <div className="text-[10px] font-mono text-fg-muted">
              Output truncated for display. Copy includes only the shown text.
            </div>
          )}
          <div className="flex justify-end">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                navigator.clipboard.writeText(
                  `Input:\n${argText}\n\nOutput:\n${outputText}`
                );
              }}
            >
              Copy
            </Button>
          </div>
        </div>
      )}
    </div>
  );
});
