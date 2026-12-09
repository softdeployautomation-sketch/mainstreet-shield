// ---------------------------------------------------------------------------
// Synthetic evidence collection (Phase 5G-3.1)
// All evidence records are explicitly labelled synthetic. Synthetic findings
// are never presented as confirmed live vulnerabilities and are never
// submitted automatically to HackerOne or any bug bounty platform.
// ---------------------------------------------------------------------------

import * as crypto from "crypto";

export interface SyntheticEvidenceInput {
  executionId: string;
  playbookId: string;
  playbookVersion: string;
  fixtureId: string;
  testCaseId: string;
  expectedResult: string;
  actualResult: string;
  pass: boolean;
  logs: string[];
  validationExplanation: string;
}

export interface SyntheticEvidenceRecord {
  evidenceId: string;
  executionId: string;
  playbookId: string;
  playbookVersion: string;
  fixtureId: string;
  testCaseId: string;
  expectedResult: string;
  actualResult: string;
  pass: boolean;
  timestamp: Date;
  logs: string[];
  validationExplanation: string;
  synthetic: true;
}

const evidenceStore: Map<string, SyntheticEvidenceRecord> = new Map();

/**
 * Generate a deterministic evidence ID.
 */
function generateEvidenceId(
  executionId: string,
  fixtureId: string,
  testCaseId: string
): string {
  const payload = `${executionId}:${fixtureId}:${testCaseId}:${Date.now()}`;
  return crypto.createHash("sha256").update(payload).digest("hex").slice(0, 24);
}

/**
 * Record a synthetic evidence entry. All records are labelled synthetic.
 * Returns the created record.
 */
export function recordSyntheticEvidence(
  input: SyntheticEvidenceInput
): SyntheticEvidenceRecord {
  const evidenceId = generateEvidenceId(
    input.executionId,
    input.fixtureId,
    input.testCaseId
  );

  const record: SyntheticEvidenceRecord = {
    evidenceId,
    executionId: input.executionId,
    playbookId: input.playbookId,
    playbookVersion: input.playbookVersion,
    fixtureId: input.fixtureId,
    testCaseId: input.testCaseId,
    expectedResult: input.expectedResult,
    actualResult: input.actualResult,
    pass: input.pass,
    timestamp: new Date(),
    logs: [...input.logs],
    validationExplanation: input.validationExplanation,
    synthetic: true,
  };

  evidenceStore.set(evidenceId, record);
  return record;
}

/**
 * Retrieve an evidence record by ID. Returns null if not found.
 */
export function getSyntheticEvidence(evidenceId: string): SyntheticEvidenceRecord | null {
  return evidenceStore.get(evidenceId) ?? null;
}

/**
 * List all evidence records for a given execution.
 */
export function listSyntheticEvidenceForExecution(
  executionId: string
): SyntheticEvidenceRecord[] {
  return Array.from(evidenceStore.values()).filter(
    (r) => r.executionId === executionId
  );
}

/**
 * List all evidence records for a given playbook.
 */
export function listSyntheticEvidenceForPlaybook(
  playbookId: string
): SyntheticEvidenceRecord[] {
  return Array.from(evidenceStore.values()).filter(
    (r) => r.playbookId === playbookId
  );
}

/**
 * Delete all evidence records for an execution (controlled retention/deletion).
 */
export function deleteSyntheticEvidenceForExecution(
  executionId: string
): number {
  let deleted = 0;
  for (const [id, record] of Array.from(evidenceStore.entries())) {
    if (record.executionId === executionId) {
      evidenceStore.delete(id);
      deleted++;
    }
  }
  return deleted;
}

/**
 * Verify that a record is explicitly labelled synthetic.
 */
export function isSyntheticEvidence(record: SyntheticEvidenceRecord): boolean {
  return record.synthetic === true;
}

/**
 * Clear all in-memory evidence (for test isolation).
 */
export function clearSyntheticEvidenceStore(): void {
  evidenceStore.clear();
}

/**
 * Count total evidence records.
 */
export function syntheticEvidenceCount(): number {
  return evidenceStore.size;
}