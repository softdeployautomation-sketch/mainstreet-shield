import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { listPlaybooks, getPlaybook } from "@/lib/assessment/playbooks";

// GET /api/mss/assessment/playbooks — list all reusable assessment playbooks
export async function GET(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const playbookId = searchParams.get("id");

  if (playbookId) {
    const playbook = await getPlaybook(playbookId);
    if (!playbook) {
      return NextResponse.json(
        { error: "playbook_not_found" },
        { status: 404 }
      );
    }
    return NextResponse.json({ playbook });
  }

  const playbooks = await listPlaybooks();
  return NextResponse.json({ playbooks });
}

export const dynamic = "force-dynamic";