import type { Metadata } from "next";
import Link from "next/link";

import { ApplyForm } from "@/components/apply-form";

export const metadata: Metadata = {
  title: "Apply for Access — MainStreet Shield",
  description:
    "Apply for access to the MainStreet Shield private lab console. Applications are open to any business.",
};

export const dynamic = "force-dynamic";

export default function ApplyPage() {
  return (
    <div className="min-h-screen bg-bg text-fg flex flex-col">
      <nav className="sticky top-0 z-50 border-b border-border bg-bg/80 backdrop-blur py-3 px-4">
        <div className="mx-auto max-w-6xl">
          <div className="flex items-center justify-between">
            <Link
              href="/"
              className="flex items-center gap-2 font-mono font-bold text-brand-600 dark:text-brand-400"
            >
              <span className="text-xl">›_</span>
              <span className="text-sm">MainStreet Shield</span>
            </Link>
          </div>
        </div>
      </nav>

      <section className="flex-1 mx-auto max-w-xl px-4 py-12 flex items-center justify-center">
        <div className="w-full rounded-xl border border-border bg-bg-elevated p-8 md:p-12">
          <div className="flex items-center gap-2 mb-6">
            <span className="text-brand-600 font-mono text-xs dark:text-brand-400">
              ›_
            </span>
            <h1 className="text-3xl font-display font-bold tracking-tight">
              Apply for access
            </h1>
          </div>
          <p className="text-fg-muted text-sm md:text-base mb-8 leading-relaxed">
            Applications are open to any business. Tell us why you need
            MainStreet Shield and we will review your request, replying by
            email. No password is needed to apply.
          </p>

          <ApplyForm />

          <p className="mt-6 text-xs font-mono text-fg-muted text-center">
            Have an invite or referral?{" "}
            <Link
              href="/signup"
              className="text-brand-600 hover:text-brand-500 underline dark:text-brand-400"
            >
              Create your account
            </Link>
          </p>
        </div>
      </section>
    </div>
  );
}
