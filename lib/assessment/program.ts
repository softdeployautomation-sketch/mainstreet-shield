import { db } from "@/lib/db";
import { computeScopeFingerprint } from "./approval";

// ---------------------------------------------------------------------------
// Program profile types (Phase 5A)
// ---------------------------------------------------------------------------

export interface ProgramAssetEntry {
  target: string;
  type?: string;
  source: string;
  evidence?: string;
  reason?: string;
  restriction?: string;
}

export interface ProgramProfileInput {
  companyId: string;
  createdById: string;
  name: string;
  source: string;
  policyVersion?: string;
  policyRetrievedAt?: Date;
  eligibleAssets?: ProgramAssetEntry[];
  excludedAssets?: ProgramAssetEntry[];
  restrictedAssets?: ProgramAssetEntry[];
  permittedCategories?: string[];
  rateLimits?: Record<string, unknown>;
  operationalRestrictions?: Record<string, unknown>;
  disclosureRequirements?: Record<string, unknown>;
  unresolvedQuestions?: Array<{ question: string; source: string; priority: string }>;
}

export interface ProgramProfile {
  id: string;
  companyId: string;
  name: string;
  source: string;
  policyVersion: string | null;
  policyRetrievedAt: Date | null;
  status: string;
  eligibleAssets: ProgramAssetEntry[];
  excludedAssets: ProgramAssetEntry[];
  restrictedAssets: ProgramAssetEntry[];
  permittedCategories: string[];
  rateLimits: Record<string, unknown>;
  operationalRestrictions: Record<string, unknown>;
  disclosureRequirements: Record<string, unknown>;
  unresolvedQuestions: Array<{ question: string; source: string; priority: string }>;
  createdAt: Date;
  updatedAt: Date;
}

export interface ScopeClassification {
  eligible: string[];
  excluded: string[];
  restricted: Array<{ target: string; restriction: string; reason: string; source: string }>;
  unresolved: Array<{ question: string; source: string; priority: string }>;
}

// ---------------------------------------------------------------------------
// Program CRUD
// ---------------------------------------------------------------------------

export async function createProgram(input: ProgramProfileInput): Promise<ProgramProfile> {
  const {
    companyId, createdById, name, source,
    policyVersion, policyRetrievedAt,
    eligibleAssets = [], excludedAssets = [], restrictedAssets = [],
    permittedCategories = [], rateLimits = {}, operationalRestrictions = {},
    disclosureRequirements = {}, unresolvedQuestions = [],
  } = input;

  const program = await db.program.create({
    data: {
      companyId,
      createdById,
      name,
      source,
      policyVersion,
      policyRetrievedAt,
      status: "active",
      eligibleAssets: eligibleAssets.length > 0 ? (eligibleAssets as any) : null,
      excludedAssets: excludedAssets.length > 0 ? (excludedAssets as any) : null,
      restrictedAssets: restrictedAssets.length > 0 ? (restrictedAssets as any) : null,
      permittedCategories: permittedCategories.length > 0 ? (permittedCategories as any) : null,
      rateLimits: Object.keys(rateLimits).length > 0 ? (rateLimits as any) : null,
      operationalRestrictions: Object.keys(operationalRestrictions).length > 0 ? (operationalRestrictions as any) : null,
      disclosureRequirements: Object.keys(disclosureRequirements).length > 0 ? (disclosureRequirements as any) : null,
      unresolvedQuestions: unresolvedQuestions.length > 0 ? (unresolvedQuestions as any) : null,
    },
  });

  return toProgramProfile(program);
}

export async function getProgram(programId: string, companyId: string): Promise<ProgramProfile | null> {
  const program = await db.program.findFirst({
    where: { id: programId, companyId },
  });
  if (!program) return null;
  return toProgramProfile(program);
}

export async function listPrograms(companyId: string): Promise<ProgramProfile[]> {
  const programs = await db.program.findMany({
    where: { companyId },
    orderBy: { updatedAt: "desc" },
  });
  return programs.map(toProgramProfile);
}

export async function updateProgram(
  programId: string,
  companyId: string,
  updates: Partial<ProgramProfileInput>
): Promise<ProgramProfile> {
  const program = await db.program.findFirst({
    where: { id: programId, companyId },
  });
  if (!program) {
    throw new Error("Program not found");
  }

  const updated = await db.program.update({
    where: { id: programId },
    data: {
      ...(updates.name !== undefined && { name: updates.name }),
      ...(updates.source !== undefined && { source: updates.source }),
      ...(updates.policyVersion !== undefined && { policyVersion: updates.policyVersion }),
      ...(updates.policyRetrievedAt !== undefined && { policyRetrievedAt: updates.policyRetrievedAt }),
      ...(updates.eligibleAssets !== undefined && {
        eligibleAssets: updates.eligibleAssets.length > 0 ? (updates.eligibleAssets as any) : null,
      }),
      ...(updates.excludedAssets !== undefined && {
        excludedAssets: updates.excludedAssets.length > 0 ? (updates.excludedAssets as any) : null,
      }),
      ...(updates.restrictedAssets !== undefined && {
        restrictedAssets: updates.restrictedAssets.length > 0 ? (updates.restrictedAssets as any) : null,
      }),
      ...(updates.permittedCategories !== undefined && {
        permittedCategories: updates.permittedCategories.length > 0 ? (updates.permittedCategories as any) : null,
      }),
      ...(updates.rateLimits !== undefined && {
        rateLimits: Object.keys(updates.rateLimits).length > 0 ? (updates.rateLimits as any) : null,
      }),
      ...(updates.operationalRestrictions !== undefined && {
        operationalRestrictions:
          Object.keys(updates.operationalRestrictions).length > 0
            ? (updates.operationalRestrictions as any)
            : null,
      }),
      ...(updates.disclosureRequirements !== undefined && {
        disclosureRequirements:
          Object.keys(updates.disclosureRequirements).length > 0
            ? (updates.disclosureRequirements as any)
            : null,
      }),
      ...(updates.unresolvedQuestions !== undefined && {
        unresolvedQuestions:
          updates.unresolvedQuestions.length > 0 ? (updates.unresolvedQuestions as any) : null,
      }),
    },
  });

  return toProgramProfile(updated);
}

// ---------------------------------------------------------------------------
// Scope classification
// ---------------------------------------------------------------------------

export function getProgramScope(program: ProgramProfile): ScopeClassification {
  return {
    eligible: (program.eligibleAssets ?? []).map((a) => a.target),
    excluded: (program.excludedAssets ?? []).map((a) => a.target),
    restricted: (program.restrictedAssets ?? []).map((a) => ({
      target: a.target,
      restriction: a.restriction ?? "restricted",
      reason: a.reason ?? "no reason provided",
      source: a.source,
    })),
    unresolved: program.unresolvedQuestions ?? [],
  };
}

export function isAssetEligible(program: ProgramProfile, target: string): boolean {
  const eligible = new Set((program.eligibleAssets ?? []).map((a) => a.target));
  const excluded = new Set((program.excludedAssets ?? []).map((a) => a.target));
  const restricted = new Set((program.restrictedAssets ?? []).map((a) => a.target));

  // Do not infer permission from hostname, domain relationship, or technical
  // accessibility. Only explicitly eligible assets are in scope.
  if (excluded.has(target)) return false;
  if (restricted.has(target)) return false;
  return eligible.has(target);
}

export function isAssetRestricted(program: ProgramProfile, target: string): boolean {
  return (program.restrictedAssets ?? []).some((a) => a.target === target);
}

export function getAssetRestriction(
  program: ProgramProfile,
  target: string
): { restriction: string; reason: string; source: string } | null {
  const entry = (program.restrictedAssets ?? []).find((a) => a.target === target);
  if (!entry) return null;
  return {
    restriction: entry.restriction ?? "restricted",
    reason: entry.reason ?? "no reason provided",
    source: entry.source,
  };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function toProgramProfile(program: any): ProgramProfile {
  return {
    id: program.id,
    companyId: program.companyId,
    name: program.name,
    source: program.source,
    policyVersion: program.policyVersion ?? null,
    policyRetrievedAt: program.policyRetrievedAt ?? null,
    status: program.status,
    eligibleAssets: (program.eligibleAssets as ProgramAssetEntry[] | null) ?? [],
    excludedAssets: (program.excludedAssets as ProgramAssetEntry[] | null) ?? [],
    restrictedAssets: (program.restrictedAssets as ProgramAssetEntry[] | null) ?? [],
    permittedCategories: (program.permittedCategories as string[] | null) ?? [],
    rateLimits: (program.rateLimits as Record<string, unknown> | null) ?? {},
    operationalRestrictions:
      (program.operationalRestrictions as Record<string, unknown> | null) ?? {},
    disclosureRequirements:
      (program.disclosureRequirements as Record<string, unknown> | null) ?? {},
    unresolvedQuestions:
      (program.unresolvedQuestions as Array<{
        question: string;
        source: string;
        priority: string;
      }> | null) ?? [],
    createdAt: program.createdAt,
    updatedAt: program.updatedAt,
  };
}

// ---------------------------------------------------------------------------
// Scope fingerprint for program (ties approval to program scope)
// ---------------------------------------------------------------------------

export function computeProgramScopeFingerprint(program: ProgramProfile): string {
  return computeScopeFingerprint({
    assetGroupId: program.id,
    scopeIncluded: (program.eligibleAssets ?? []).map((a) => a.target).sort(),
    scopeExcluded: (program.excludedAssets ?? []).map((a) => a.target).sort(),
    selectedPlaybookIds: [],
    relevantModules: [],
    assessmentObjective: `Program assessment: ${program.name}`,
  });
}
