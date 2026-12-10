"use client";

import { useState } from "react";

const MIN_WHY = 20;
const MAX_WHY = 2000;
const MAX_NAME = 100;

export function ApplyForm() {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [why, setWhy] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, name, why }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(
          (data as { error?: string }).error ??
            "Something went wrong. Please try again.",
        );
        return;
      }
      setDone(true);
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  if (done) {
    return (
      <div className="rounded-lg border border-brand-500/30 bg-brand-500/10 p-6">
        <h2 className="text-lg font-display font-bold text-fg mb-2">
          Application received
        </h2>
        <p className="text-sm text-fg-muted leading-relaxed">
          We review applications and reply by email. If approved, you will need
          an invite or referral link to create your account and sign in.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      {error && (
        <div
          className="rounded border border-red-500/30 bg-red-50/40 p-3 text-sm text-red-700 dark:bg-red-900/10 dark:text-red-300"
          role="alert"
        >
          {error}
        </div>
      )}

      <div className="space-y-2">
        <label
          htmlFor="apply-email"
          className="block text-xs font-mono text-fg-muted"
        >
          Email address
        </label>
        <input
          id="apply-email"
          name="email"
          type="email"
          required
          autoComplete="email"
          className="w-full rounded border border-border bg-white px-4 py-3.5 text-sm text-fg focus:ring-2 focus:ring-brand-500 transition-colors dark:bg-bg-elevated dark:text-fg"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@company.com"
        />
      </div>

      <div className="space-y-2">
        <label
          htmlFor="apply-name"
          className="block text-xs font-mono text-fg-muted"
        >
          Name (optional)
        </label>
        <input
          id="apply-name"
          name="name"
          type="text"
          autoComplete="name"
          maxLength={MAX_NAME}
          className="w-full rounded border border-border bg-white px-4 py-3.5 text-sm text-fg focus:ring-2 focus:ring-brand-500 transition-colors dark:bg-bg-elevated dark:text-fg"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Your name"
        />
      </div>

      <div className="space-y-2">
        <label
          htmlFor="apply-why"
          className="block text-xs font-mono text-fg-muted"
        >
          Why do you need MainStreet Shield?
        </label>
        <textarea
          id="apply-why"
          name="why"
          rows={6}
          required
          minLength={MIN_WHY}
          maxLength={MAX_WHY}
          aria-describedby="apply-why-hint"
          className="w-full rounded border border-border bg-white px-4 py-3.5 text-sm text-fg focus:ring-2 focus:ring-brand-500 transition-colors dark:bg-bg-elevated dark:text-fg"
          value={why}
          onChange={(e) => setWhy(e.target.value)}
          placeholder="Tell us about your business, what you want to secure, and why you need access to the lab..."
        />
        <p id="apply-why-hint" className="text-[11px] font-mono text-fg-muted">
          {MIN_WHY}–{MAX_WHY} characters. {why.length} used.
        </p>
      </div>

      <button
        type="submit"
        disabled={loading}
        className={`w-full rounded bg-brand-600 text-white font-mono font-bold py-4 hover:bg-brand-700 transition-colors ${
          loading ? "opacity-80 cursor-not-allowed" : ""
        }`}
      >
        {loading ? "Submitting…" : "Submit application"}
      </button>
    </form>
  );
}
