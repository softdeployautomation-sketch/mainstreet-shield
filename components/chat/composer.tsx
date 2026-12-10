"use client";

import * as React from "react";
import { Paperclip, Square } from "lucide-react";

interface ComposerProps {
  onSend: (text: string) => void;
  onStop: () => void;
  onAttach: () => void;
  sending: boolean;
  disabled?: boolean;
  pendingFiles: Array<{ kind: "image" | "file"; name: string; dataUrl: string }>;
  onRemoveFile: (index: number) => void;
}

export function Composer({
  onSend,
  onStop,
  onAttach,
  sending,
  disabled = false,
  pendingFiles,
  onRemoveFile,
}: ComposerProps) {
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);
  // Draft lives here so keystrokes never re-render the transcript.
  const [draft, setDraft] = React.useState("");

  const canSend = !sending && !disabled && (draft.trim().length > 0 || pendingFiles.length > 0);

  const handleSend = React.useCallback(() => {
    if (!canSend) return;
    onSend(draft);
    setDraft("");
  }, [canSend, draft, onSend]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items ?? [];
    for (const item of items) {
      if (item.type.startsWith("image/")) {
        e.preventDefault();
        onAttach();
      }
    }
  };

  React.useEffect(() => {
    const ta = textareaRef.current;
    if (ta) {
      ta.style.height = "auto";
      ta.style.height = `${ta.scrollHeight}px`;
    }
  }, [draft]);

  return (
    <div className="border-t border-border p-3 bg-bg-elevated">
      <div className="flex items-end gap-2">
        {pendingFiles.length > 0 && (
          <div className="flex gap-1 p-1 rounded border border-border bg-surface-hover overflow-x-auto">
            {pendingFiles.map((f, i) => (
              <div key={i} className="flex items-center gap-1.5 rounded border border-border bg-bg-elevated px-2 py-1 text-[10px] text-fg">
                <span
                  className="w-3 h-3 rounded-full border border-border"
                  aria-hidden="true"
                />
                <span className="truncate max-w-[30vw]">{f.name}</span>
                <button
                  onClick={() => onRemoveFile(i)}
                  className="text-fg-muted hover:text-severity-critical"
                  title="Remove"
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        )}
        <textarea
          ref={textareaRef}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          placeholder="Ask the MSS Agent…"
          disabled={disabled || sending}
          rows={1}
          className="flex-1 resize-none border border-border rounded-md bg-bg-elevated text-sm text-fg placeholder:text-fg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 disabled:opacity-60"
        />
        <button
          onClick={() => void onAttach()}
          disabled={disabled || sending}
          className="pressable rounded-md border border-border bg-bg-elevated text-fg p-2 hover:bg-surface-hover disabled:opacity-60 disabled:pointer-events-none"
          title="Attach files / images"
          aria-label="Attach files"
        >
          <Paperclip className="w-4 h-4" />
        </button>
        <button
          onClick={() => (sending ? onStop() : handleSend())}
          disabled={!sending && !canSend}
          className="pressable pressable-glow rounded-md bg-brand-600 px-3 py-2 text-xs font-bold text-white shadow-[0_6px_24px_-12px_var(--color-brand-600)] disabled:opacity-60 disabled:cursor-not-allowed hover:!bg-brand-500 disabled:hover:!bg-brand-600"
        >
          {sending ? (
            <>
              <Square className="w-4 h-4 mr-1" /> Stop
            </>
          ) : (
            "Send"
          )}
        </button>
      </div>
    </div>
  );
}
