'use client';

import Link from "next/link";
import React from "react";
import { Shield } from "lucide-react";

const NAV = [
  { label: "How it works", href: "#how-it-works" },
  { label: "Dashboard", href: "#dashboard" },
  { label: "Agent", href: "#agent" },
  { label: "Request access", href: "/apply" },
];

const PARTICLE_COUNT = 24;

const HeroShieldField = () => {
  const [isActive, setIsActive] = React.useState(false);
  React.useEffect(() => {
    const t = setTimeout(() => setIsActive(true), 300);
    return () => clearTimeout(t);
  }, []);

  return (
    <section className="relative overflow-hidden bg-bg" aria-label="Live agent status">
      <div className="absolute inset-0 w-full h-full -z-10">
        <svg className="w-full h-full" viewBox="0 0 1000 700" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <linearGradient id="shieldGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="currentColor" stopOpacity="0.06" />
              <stop offset="100%" stopColor="currentColor" stopOpacity="0.02" />
            </linearGradient>
            <filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="6" result="blur" />
              <feComposite in="SourceGraphic" in2="blur" operator="over" />
            </filter>
          </defs>

          <path d="M 500 60 C 320 60 200 140 200 220 C 200 340 350 460 500 560 C 650 460 800 340 800 220 C 800 140 680 60 500 60 Z" fill="none" stroke="currentColor" strokeOpacity="0.15" strokeWidth="2" className="transition-opacity duration-1000" />
          <path d="M 500 60 C 320 60 200 140 200 220 C 200 340 350 460 500 560 C 650 460 800 340 800 220 C 800 140 680 60 500 60 Z" fill="none" stroke="currentColor" strokeOpacity={0.35} strokeWidth="1.5" className={`transition-all duration-2000 ${isActive ? "stroke-opacity-60" : "stroke-opacity-35"}`} />

          {Array.from({ length: 12 }, (_, i) => (
            <line key={i} x1={200 + i * 50} y1={180 + (i % 3) * 60} x2={200 + i * 50 + 40} y2={180 + ((i + 1) % 3) * 60} stroke="currentColor" strokeOpacity="0.1" strokeWidth="1" className={`animate-[dash_2s_ease-in-out_infinite] ${isActive ? "stroke-opacity-40" : "stroke-opacity-10"}`} />
          ))}

          <line x1="150" y1={300} x2={850} y2={300} stroke="currentColor" strokeOpacity={0.25} strokeWidth="1" className={`animate-scan ${isActive ? "stroke-brand-400" : "stroke-fg-muted"}`} />

          {Array.from({ length: PARTICLE_COUNT }, (_, i) => {
            const cx = 180 + (i * 53) % 640;
            const cy = 200 + (i * 37) % 300;
            const delay = i * 0.08;
            return (
              <circle key={i} cx={cx} cy={cy} r={3} fill="currentColor" fillOpacity={0.4} className={`animate-pulse ${isActive ? "fill-brand-400" : "fill-fg-muted"} transition-all duration-2000`} style={{ animationDelay: `${delay}s`, animationDuration: "3s" }} />
            );
          })}

          <circle cx={500} cy={290} r={isActive ? 120 : 40} fill="currentColor" fillOpacity={0.03} className={`transition-all duration-3000 ease-in-out ${isActive ? "opacity-40" : "opacity-0"}`} />
        </svg>
      </div>

      <div className="mx-auto max-w-6xl px-4 py-24 text-center relative z-10">
        <div className="glow-border inline-flex items-center gap-2 rounded border border-border/50 bg-bg-elevated/80 backdrop-blur-sm px-3 py-1 text-xs font-mono text-fg mb-8">
          <span className={`relative flex h-2 w-2 rounded-full ${isActive ? "bg-brand-500 animate-pulse" : "bg-fg-muted animate-[ping_2s_cubic-bezier(0,0,0.2,1)_infinite]"}`} aria-label="Live agent status"></span>
          <span className="font-bold">Lab console available</span>
        </div>
        <h1 className="text-5xl md:text-7xl font-display font-bold tracking-tight mb-6">
          MainStreet{" "}
          <span className="text-flow">Shield</span>
        </h1>
        <p className="text-lg md:text-xl text-fg-muted max-w-2xl mx-auto mb-10 leading-relaxed">
          Research security at scale. MainStreet Shield is a private lab console where companies define what to secure, humans run test workflows, and autonomous agents hunt bugs — all under your approval.
        </p>
        <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
          <Link href="/apply" className="pressable pressable-glow flex-1 sm:flex-none px-8 py-4 rounded border border-border bg-bg-elevated text-fg font-mono hover:bg-brand-50 dark:hover:bg-brand-500/10 transition-colors text-center">
            Request Access
          </Link>
        </div>
      </div>

      <div className="absolute bottom-8 left-8 flex items-center gap-2 text-xs font-mono text-fg-muted opacity-60 hover:opacity-100 transition-opacity">
        <span className={`h-2 w-2 rounded-full ${isActive ? "bg-brand-500 animate-pulse" : "bg-fg-muted"}`} aria-label="Agent online"></span>
        <span>Agent standing by</span>
      </div>
    </section>
  );
};

export default function ClientHomePage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const [error, setError] = React.useState<string | undefined>();
  const [prefersReduced, setPrefersReduced] = React.useState(false);

  React.useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    setPrefersReduced(media.matches);
    const handler = () => setPrefersReduced(media.matches);
    media.addEventListener("change", handler);
    return () => media.removeEventListener("change", handler);
  }, []);

  React.useEffect(() => {
    searchParams.then((params) => {
      const err = Array.isArray(params.error) ? params.error[0] : params.error;
      if (err) setError(err);
    });
  }, [searchParams]);

  return (
    <div className="min-h-screen bg-bg text-fg selection:bg-brand-200 selection:text-fg">
      <nav className="sticky top-0 z-50 border-b border-border bg-bg/80 backdrop-blur">
        <div className="mx-auto max-w-6xl px-4 py-3">
          <div className="flex items-center justify-between">
            <Link href="/" className="flex items-center gap-2 font-mono font-bold text-brand-600 dark:text-brand-400">
              <Shield className="h-5 w-5" />
              <span className="text-sm">MainStreet Shield</span>
            </Link>
            <div className="hidden md:flex items-center gap-6 text-xs font-mono text-fg-muted">
              {NAV.map((item) => (
                <Link
                  key={item.label}
                  href={item.href}
                  className="hover:text-brand-600 dark:hover:text-brand-400 transition-colors"
                >
                  {item.label}
                </Link>
              ))}
              <Link
                href="/apply"
                className="pressable rounded border border-brand-200/40 bg-bg-elevated px-3 py-1 text-brand-700 dark:text-brand-300 hover:bg-brand-100 dark:hover:bg-brand-800 transition-colors"
              >
                Request Access
              </Link>
            </div>
          </div>
        </div>
      </nav>
      <HeroShieldField />
      {error && (
        <section className="mx-auto max-w-6xl px-4 py-4 border-t border-border">
          <div className="rounded border border-red-500/30 bg-red-50/40 p-4 text-red-700 text-sm font-mono">
            {error}
          </div>
        </section>
      )}
      <section id="how-it-works" className="mx-auto max-w-6xl px-4 py-20 border-t border-border">
        <h2 className="text-3xl font-mono font-bold mb-12 text-left">How it works</h2>
        <div className="grid md:grid-cols-3 gap-8">
          {[
            {
              title: "1. Apply for access",
              desc: "Applications are open to any business. Tell us why you need MainStreet Shield, and we review your request and reply by email.",
            },
            {
              title: "2. Get your lab",
              desc: "Approved applicants receive an invite or referral to create their account, then a private lab console — a secured environment where you define what to test, run workflows, and operate the Cline agent — all under your approval.",
            },
            {
              title: "3. Run workflows",
              desc: "Humans see all test targets and workflows. Add your own. The Cline agent can assist or take full control of bug hunting — you approve every action.",
            },
          ].map((item) => (
            <div key={item.title} className="card-lift rounded-xl border border-border bg-bg-elevated p-6">
              <h3 className="text-lg font-mono font-bold text-brand-400 mb-3">{item.title}</h3>
              <p className="text-fg-muted text-sm leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>
      <section id="dashboard" className="mx-auto max-w-6xl px-4 py-20 border-t border-border">
        <h2 className="text-3xl font-display font-bold mb-12 text-left">Human dashboard</h2>
        <div className="card-lift rounded-xl border border-border bg-bg-elevated p-6">
          <div className="flex gap-4 mb-4">
            <span className="px-2 py-1 rounded bg-brand-500/20 border border-brand-500/30 text-xs font-mono text-brand-700 dark:text-brand-300">● Lab console ready</span>
            <span className="px-2 py-1 rounded border border-border text-xs font-mono text-fg-muted">Workflows on demand</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded border border-border">
              <div className="text-xs font-mono text-fg-muted mb-1">Company onboarding</div>
              <div className="font-semibold text-fg">Add your business details</div>
            </div>
            <div className="p-4 rounded border border-border">
              <div className="text-xs font-mono text-fg-muted mb-1">Workflow builder</div>
              <div className="font-semibold text-fg">Create and run test workflows</div>
            </div>
          </div>
        </div>
      </section>
      <section id="agent" className="mx-auto max-w-6xl px-4 py-20 border-t border-border">
        <h2 className="text-3xl font-display font-bold mb-12 text-left">Agent tab — bug hunting</h2>
        <div className="card-lift rounded-xl border border-border bg-bg-elevated p-6">
          <p className="text-fg-muted text-sm mb-6">
            The Cline agent works inside your lab console over SSH and VNC.
            Assist mode (you approve each action) or full-control autonomous
            bug hunting — you hold the kill switch.
          </p>
          <div className="flex flex-col sm:flex-row gap-4">
            <Link href="/apply" className="pressable pressable-glow flex-1 sm:flex-none px-8 py-4 bg-brand-600 text-white font-mono font-bold rounded hover:bg-brand-700 transition-colors text-center">
              Apply for access
            </Link>
          </div>
        </div>
      </section>
      <section id="request-access" className="mx-auto max-w-6xl px-4 py-20 border-t border-border">
        <div className="rounded-xl border border-brand-200/40 bg-brand-50/40 p-8 text-center dark:bg-brand-800/10 dark:border-brand-700/30">
          <h2 className="text-3xl font-display font-bold mb-4">Request access</h2>
          <p className="text-fg-muted text-sm mb-6 max-w-xl mx-auto">
            Applications are open. Tell us why your business needs the lab
            console, and we'll review your request and reply by email. If
            approved, you'll need an invite or referral link to create your
            account.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <Link href="/apply" className="pressable pressable-glow inline-flex items-center gap-2 px-8 py-3 bg-brand-600 text-white font-mono font-bold rounded hover:bg-brand-700 transition-colors">
              Apply for access ›
            </Link>
          </div>
        </div>
      </section>
      <footer className="mx-auto max-w-6xl px-4 py-12 border-t border-border">
        <div className="flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="flex items-center gap-2 font-mono font-bold text-brand-600 dark:text-brand-400">
            <Shield className="h-5 w-5" />
            <span>MainStreet Shield</span>
          </div>
          <p className="text-xs text-fg-muted">
            © {new Date().getFullYear()} MainStreet Shield. Private lab console,
            real security workflows.
          </p>
        </div>
      </footer>

      <style jsx>{`
        @keyframes scan {
          0% { transform: translateY(-100%); }
          100% { transform: translateY(100%); }
        }
        .animate-scan {
          animation: scan 4s linear infinite;
        }
        @keyframes ping {
          0% { transform: scale(0.8); opacity: 0.5; }
          75% { transform: scale(1.2); opacity: 0.2; }
          100% { transform: scale(1); opacity: 0.5; }
        }
        .animate-\\[ping_2s_cubic-bezier\\(0,0,0.2,1\\)_infinite\\] {
          animation: ping 2s cubic-bezier(0, 0, 0.2, 1) infinite;
        }
        @media (prefers-reduced-motion: reduce) {
          .animate-scan,
          .animate-pulse,
          .animate-\\[ping_2s_cubic-bezier\\(0,0,0.2,1\\)_infinite\\] {
            animation: none !important;
            transition: none !important;
          }
          .animate-scan {
            transform: translateY(0);
          }
        }
      `}</style>
    </div>
  );
}
