"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Zap } from "lucide-react";

interface AutonomyToggleProps {
  enabled: boolean;
  onChange?: (enabled: boolean) => void;
}

export function AutonomyToggle({ enabled, onChange }: AutonomyToggleProps) {
  // Optimistic local state so the switch flips immediately; synced from the
  // server-provided `enabled` prop on mount and whenever it changes.
  const [localEnabled, setLocalEnabled] = useState(enabled);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setLocalEnabled(enabled);
  }, [enabled]);

  const save = useCallback(async (next: boolean) => {
    setError("");
    setSaving(true);
    try {
      const res = await fetch("/api/settings/cline", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ autonomousEnabled: next }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Failed to save autonomy setting");
      }
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
      onChange?.(next);
    } catch (err) {
      // Revert optimistic flip on failure.
      setLocalEnabled(!next);
      setError(err instanceof Error ? err.message : "Failed to save autonomy setting");
    } finally {
      setSaving(false);
    }
  }, [onChange]);

  const toggle = useCallback(() => {
    const next = !localEnabled;
    setLocalEnabled(next);
    void save(next);
  }, [localEnabled, save]);

  return (
    <div className="rounded-xl border border-border bg-bg-elevated p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-display font-bold text-fg flex items-center gap-2">
            <Zap className="w-5 h-5 text-brand-600 dark:text-brand-400" />
            Agent autonomy
          </h2>
          <p className="mt-1 text-sm text-fg-muted">
            {localEnabled
              ? "Agent decides and proceeds. You get an email about each action; nothing waits for you."
              : "Agent emails you an approval request and waits. Approve or deny from the exact chat session."}
          </p>
          <p className="mt-2 text-xs text-fg-muted">
            <AlertTriangle className="w-3 h-3 mr-1 inline text-rose-500" />
            Hard-stop actions (scope change, PII, DoS, shell/RCE) always require your approval.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs font-mono text-fg-muted">
            {localEnabled ? "ON — autonomous" : "OFF — approval required"}
          </span>
          <button
            type="button"
            onClick={toggle}
            disabled={saving}
            aria-pressed={localEnabled}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${
              localEnabled ? "bg-brand-600 border-brand-600" : "bg-zinc-800 border-zinc-700"
            }`}
          >
            <span
              className={`block h-4 w-4 rounded-full bg-white transition-transform ${
                localEnabled ? "translate-x-5" : "translate-x-1"
              }`}
            />
          </button>
          {saving && <span className="text-[10px] font-mono text-fg-muted">Saving…</span>}
          {saved && <span className="text-[10px] font-mono text-emerald-400">Saved.</span>}
          {error && <p className="mt-1 text-xs text-rose-400">{error}</p>}
        </div>
      </div>
    </div>
  );
}
