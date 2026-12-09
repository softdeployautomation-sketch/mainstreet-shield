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
// Shared program-scope validation boundary (Phase 5G-2A)
// ---------------------------------------------------------------------------

/**
 * Result of validating a single asset against program scope.
 */
export interface AssetValidationResult {
  target: string;
  type: string | null;
  eligible: boolean;
  reason: string | null;
  /** One of: "eligible", "excluded", "restricted", "not_eligible", "type_mismatch", "unknown" */
  classification: "eligible" | "excluded" | "restricted" | "not_eligible" | "type_mismatch" | "unknown";
}

/**
 * Validates a list of asset targets against program-level scope.
 *
 * This is the single shared enforcement boundary for program-scope validation.
 * An asset may enter an assessment workflow only if:
 *  1. It belongs to the program associated with the assessment (group.programId === program.id)
 *  2. It is explicitly present in the program's eligible asset list
 *  3. It is not in the program's excluded or restricted assets
 *  4. Its asset type and identifier match the official scope representation (exact match, no inference)
 *
 * Asset-group `inScope=true` is NOT consulted here — it never overrides
 * program-level ineligibility.
 *
 * Returns one result per input asset. Fail closed: unknown/ineligible assets
 * are rejected with a clear reason.
 */
export function validateAssetsForAssessment(
  program: ProgramProfile,
  assets: Array<{ target: string; type?: string | null }>
): AssetValidationResult[] {
  const eligible = new Map<string, ProgramAssetEntry>();
  for (const a of program.eligibleAssets ?? []) {
    eligible.set(a.target, a);
  }
  const excluded = new Set((program.excludedAssets ?? []).map((a) => a.target));
  const restricted = new Map<string, ProgramAssetEntry>();
  for (const a of program.restrictedAssets ?? []) {
    restricted.set(a.target, a);
  }

  return assets.map((asset) => {
    const { target, type: assetType } = asset;

    // Exact match required — no wildcard, parent-domain, suffix, or inferred ownership
    const eligibleEntry = eligible.get(target);
    if (!eligibleEntry) {
      // Check if it's explicitly excluded or restricted
      if (excluded.has(target)) {
        return {
          target,
          type: assetType ?? null,
          eligible: false,
          reason: `Asset "${target}" is explicitly excluded from program "${program.name}"`,
          classification: "excluded",
        };
      }
      if (restricted.has(target)) {
        const entry = restricted.get(target)!;
        return {
          target,
          type: assetType ?? null,
          eligible: false,
          reason: `Asset "${target}" is restricted in program "${program.name}": ${entry.reason ?? "no reason provided"}`,
          classification: "restricted",
        };
      }
      // Not in eligible, not excluded, not restricted → unknown
      return {
        target,
        type: assetType ?? null,
        eligible: false,
        reason: `Asset "${target}" is not in the eligible asset list for program "${program.name}"`,
        classification: "not_eligible",
      };
    }

    // Asset is in eligible list — verify type matches if a type was provided
    if (assetType && eligibleEntry.type && assetType !== eligibleEntry.type) {
      return {
        target,
        type: assetType,
        eligible: false,
        reason: `Asset "${target}" type mismatch: expected "${eligibleEntry.type}", got "${assetType}"`,
        classification: "type_mismatch",
      };
    }

    return {
      target,
      type: assetType ?? eligibleEntry.type ?? null,
      eligible: true,
      reason: null,
      classification: "eligible",
    };
  });
}

/**
 * Convenience wrapper: returns only the targets that passed validation,
 * along with a structured rejection list for those that failed.
 */
export interface ProgramScopeValidation {
  eligible: AssetValidationResult[];
  rejected: AssetValidationResult[];
  allEligible: boolean;
}

export function validateProgramScope(
  program: ProgramProfile,
  assets: Array<{ target: string; type?: string | null }>
): ProgramScopeValidation {
  const results = validateAssetsForAssessment(program, assets);
  const eligible = results.filter((r) => r.eligible);
  const rejected = results.filter((r) => !r.eligible);
  return {
    eligible,
    rejected,
    allEligible: rejected.length === 0,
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

export function computeProgramScopeFingerprint(
  program: ProgramProfile,
  assetGroupId: string
): string {
  // Fail closed: require a non-empty asset-group ID. A program ID is NOT a
  // substitute for the actual asset-group ID — the fingerprint must represent
  // the specific asset-group authorization state.
  if (!assetGroupId || assetGroupId.trim().length === 0) {
    throw new Error(
      "computeProgramScopeFingerprint: assetGroupId is required"
    );
  }

  return computeScopeFingerprint({
    assetGroupId,
    scopeIncluded: (program.eligibleAssets ?? []).map((a) => a.target).sort(),
    scopeExcluded: (program.excludedAssets ?? []).map((a) => a.target).sort(),
    scopeRestricted: (program.restrictedAssets ?? [])
      .map((a) => a.target)
      .sort(),
    selectedPlaybookIds: [],
    relevantModules: [],
    assessmentObjective: `Program assessment: ${program.name}`,
  });
}
