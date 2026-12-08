import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { z } from "zod";
import fs from "fs/promises";
import path from "path";

const RESULT_SCHEMA_PATH = path.join(process.cwd(), "framework", "result-schema.json");

// Zod schema matching framework/result-schema.json
const resultSchema = z.object({
  test_id: z.string().min(3).max(64).regex(/^[A-Z0-9_-]+$/),
  module: z.string().regex(/^[a-z][a-z0-9_]*$/),
  module_version: z.string().regex(/^\d+\.\d+\.\d+$/),
  test_environment: z.enum(["localhost_only", "isolated_network"]),
  synthetic_target: z
    .string()
    .min(1)
    .max(500)
    .regex(/^http:\/\/127\.0\.0\.1:\d+(\/.*)?$|^http:\/\/localhost:\d+(\/.*)?$/),
  timestamp: z.string().datetime({ offset: true }),
  outcome: z.enum(["pass", "fail", "inconclusive"]),
  expected_behavior: z.string().min(5).max(1000),
  observed_behavior: z.string().min(5).max(1000),
  evidence_references: z.array(z.string().regex(/^EV-\d+$/)).default([]),
  hypothesis_or_confirmed: z.enum(["hypothesis", "confirmed"]),
  confidence: z.number().min(0).max(1),
  recommended_remediation: z.string().min(10).max(1000),
  mss_asset_id: z.string().nullable().optional(),
  mss_finding_id: z.string().nullable().optional(),
}).strict();

// POST /api/mss/framework/results — Ingest a validated synthetic test result
export async function POST(req: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
    }

    const user = await db.user.findUnique({
      where: { id: session.userId },
      include: { company: true },
    });
    if (!user || !user.company) {
      return NextResponse.json({ error: "user has no company" }, { status: 403 });
    }

    const body = await req.json();

    // Validate against result-schema.json
    let parsed;
    try {
      parsed = resultSchema.parse(body);
    } catch (err) {
      if (err instanceof z.ZodError) {
        return NextResponse.json(
          {
            error: "schema validation failed",
            details: err.errors.map((e) => ({ path: e.path.join("."), message: e.message })),
          },
          { status: 400 }
        );
      }
      return NextResponse.json({ error: "invalid input" }, { status: 400 });
    }

    // Store the validated result as evidence in AgentFinding.
    // This is a test result, not a vulnerability finding:
    // - status remains "open" (not confirmed)
    // - accessType is "http" (synthetic HTTP test)
    // - evidence carries the full result-schema-compliant object PLUS a
    //   machine-readable source discriminator so consumers can distinguish
    //   synthetic test evidence from real vulnerability findings without
    //   relying on fragile title-prefix or free-text humanNote parsing.
    // - No automatic finding creation, no memory updates, no confirmation
    const evidenceWithSource = {
      ...parsed,
      source: "synthetic_test_result",
      result_type: "synthetic_test",
    };
    const finding = await db.agentFinding.create({
      data: {
        companyId: user.company.id,
        userId: session.userId,
        title: `BOLA test: ${parsed.test_id}`,
        accessType: "http",
        target: parsed.synthetic_target,
        evidence: evidenceWithSource,
        status: "open",
        humanNote: "Synthetic BOLA test result — not a confirmed vulnerability finding (source: synthetic_test_result)",
      },
    });

    return NextResponse.json(
      {
        ok: true,
        findingId: finding.id,
        test_id: parsed.test_id,
        outcome: parsed.outcome,
        hypothesis_or_confirmed: parsed.hypothesis_or_confirmed,
        message: "Test result ingested and validated against result-schema.json",
      },
      { status: 201 }
    );
  } catch (error) {
    return NextResponse.json({ error: "internal error" }, { status: 500 });
  }
}

// GET /api/mss/framework/results — Retrieve stored synthetic test results
export async function GET(req: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
    }

    const user = await db.user.findUnique({
      where: { id: session.userId },
      include: { company: true },
    });
    if (!user || !user.company) {
      return NextResponse.json({ error: "user has no company" }, { status: 403 });
    }

    // Retrieve test results stored as AgentFindings with accessType "http".
    // Filter by evidence.module in code since Prisma JSON filtering varies by version.
    const findings = await db.agentFinding.findMany({
      where: {
        companyId: user.company.id,
        accessType: "http",
      },
      orderBy: { createdAt: "desc" },
    });

    // Type for the evidence payload stored in AgentFinding.evidence
    type TestResultEvidence = {
      test_id?: string;
      module?: string;
      module_version?: string;
      outcome?: string;
      hypothesis_or_confirmed?: string;
      confidence?: number;
      source?: string;
      result_type?: string;
      [key: string]: unknown;
    };

    // A record is a synthetic test result ONLY when evidence carries the
    // explicit discriminator (source === "synthetic_test_result" AND
    // result_type === "synthetic_test"). Records without the explicit
    // discriminator are NOT classified as synthetic, even if module === "bola_idor".
    const isSyntheticTestResult = (ev: TestResultEvidence | null) =>
      ev?.source === "synthetic_test_result" && ev?.result_type === "synthetic_test";

    const results = findings
      .filter((f) => isSyntheticTestResult(f.evidence as TestResultEvidence | null))
      .map((f) => {
        const ev = f.evidence as TestResultEvidence | null;
        return {
          id: f.id,
          test_id: ev?.test_id,
          module: ev?.module,
          module_version: ev?.module_version,
          outcome: ev?.outcome,
          hypothesis_or_confirmed: ev?.hypothesis_or_confirmed,
          confidence: ev?.confidence,
          source: ev?.source,
          result_type: ev?.result_type,
          target: f.target,
          title: f.title,
          status: f.status,
          createdAt: f.createdAt,
          evidence: f.evidence,
        };
      });

    return NextResponse.json({ results });
  } catch (error) {
    return NextResponse.json({ error: "internal error" }, { status: 500 });
  }
}

export const dynamic = "force-dynamic";