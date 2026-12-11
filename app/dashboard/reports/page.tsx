import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";

import { getSession, requirePasswordUser } from "@/lib/auth";
import { ReportsTable, type ReportTableRow } from "@/components/reports-table";

interface ApiReportDoc {
  id: string;
  groupId: string;
  groupName?: string | null;
  title: string;
  version: number;
  createdAt?: string;
  updatedAt?: string;
}

export const metadata: Metadata = {
  title: "Reports — MainStreet Shield",
};

export const dynamic = "force-dynamic";

export default async function ReportsPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const pw = await requirePasswordUser(session);
  if (!pw.user) redirect("/login");
  if (pw.needPassword) redirect("/settings?need-password=1");
  const cookieStore = await cookies();
  const sessionToken = cookieStore.get("shield-session")?.value;
  let res: Response | null = null;
  try {
    res = await fetch(
      `${process.env.NEXTAUTH_URL ?? "http://localhost:3000"}/api/mss/agent/report-documents`,
      {
        cache: "no-store",
        headers: {
          ...(sessionToken ? { cookie: `shield-session=${sessionToken}` } : {}),
        },
      },
    );
  } catch {
    res = null;
  }
  if (!res || !res.ok) {
    return (
      <section className="py-8">
        <div className="py-8">
          <h1 className="font-mono font-bold text-lg text-fg mb-4">Reports</h1>
          <p className="text-sm text-fg-muted font-mono mb-6">Failed to load reports.</p>
        </div>
      </section>
    );
  }
  const payload = (await res.json()) as { documents?: ApiReportDoc[] };
  const documents: ReportTableRow[] = (payload.documents ?? []).map((doc) => ({
    id: doc.id,
    groupId: doc.groupId,
    groupName: doc.groupName ?? null,
    title: doc.title,
    version: doc.version,
    createdAt: doc.createdAt ?? new Date(0).toISOString(),
    updatedAt: doc.updatedAt ?? new Date(0).toISOString(),
  }));

  return (
    <section className="py-8">
      <div className="py-8">
        <div className="flex items-center justify-between mb-6">
          <h1 className="font-mono font-bold text-lg text-fg">Reports</h1>
          <Link
            href="/dashboard/assets"
            className="font-mono text-xs bg-brand-600 hover:bg-brand-500 text-white px-3 py-1.5 rounded"
          >
            Asset groups
          </Link>
        </div>
        <p className="text-sm text-fg-muted font-mono mb-6">
          Scan reports and exported documents grouped by asset group. Newest reports are shown first.
        </p>
        <ReportsTable documents={documents} />
      </div>
    </section>
  );
}
