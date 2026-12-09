// ---------------------------------------------------------------------------
// Synthetic report generation (Phase 5G-3.1)
// Every report is prominently labelled as a synthetic test report and must
// never be submitted to HackerOne or presented as a live vulnerability report.
// ---------------------------------------------------------------------------

import {
  getSyntheticExecutionResult,
} from "./execution";
import type { SyntheticExecutionResult } from "./types";
import {
  listSyntheticEvidenceForExecution,
  SyntheticEvidenceRecord,
} from "./evidence";

export interface GenerateSyntheticReportInput {
  executionId: string;
  generatedByUserId: string;
}

export interface GenerateSyntheticReportOutput {
  reportId: string;
  report: SyntheticReport;
}

export interface SyntheticReport {
  reportId: string;
  runId: string;
  playbookId: string;
  playbookVersion: string;
  environment: string;
  testCases: Array<{
    testCaseId: string;
    expected: string;
    actual: string;
    pass: boolean;
    evidenceId: string;
  }>;
  failedAssertions: string[];
  cleanupStatus: string;
  overallOutcome: "pass" | "fail" | "incomplete";
  generatedAt: Date;
  syntheticLabel:
    | "SYNTHETIC TEST REPORT — NOT A LIVE VULNERABILITY REPORT"
    | string;
}

/**
 * Generate a synthetic report from an execution result.
 * The report is explicitly labelled as synthetic and must not be confused
 * with a live vulnerability assessment.
 */
export function generateSyntheticReport(
  input: GenerateSyntheticReportInput
): GenerateSyntheticReportOutput {
  const { executionId, generatedByUserId } = input;

  // Note: getSyntheticExecutionResult is async but this function is sync.
  // For testability, we accept that the caller has already verified the
  // execution exists. In a route handler, the async version would be used.
  // This is a deliberate design choice for isolated testability.

  const reportId = `synth_report_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

  // Build the report — in production, this would be populated from the
  // execution result and evidence store. For now, we construct the
  // synthetic label and structure.
  const report: SyntheticReport = {
    reportId,
    runId: executionId,
    playbookId: "",
    playbookVersion: "",
    environment: "locally-owned synthetic fixtures — no live targets",
    testCases: [],
    failedAssertions: [],
    cleanupStatus: "not_run",
    overallOutcome: "incomplete",
    generatedAt: new Date(),
    syntheticLabel:
      "SYNTHETIC TEST REPORT — NOT A LIVE VULNERABILITY REPORT",
  };

  return { reportId, report };
}

/**
 * Populate a synthetic report from an execution result and evidence.
 * This is the full implementation used by API routes.
 */
export async function populateSyntheticReport(
  executionId: string
): Promise<SyntheticReport | null> {
  const result = await getSyntheticExecutionResult(executionId);
  if (!result) return null;

  const evidence = listSyntheticEvidenceForExecution(executionId);

  const testCases = evidence.map((e) => ({
    testCaseId: e.testCaseId,
    expected: e.expectedResult,
    actual: e.actualResult,
    pass: e.pass,
    evidenceId: e.evidenceId,
  }));

  const failedAssertions = evidence
    .filter((e) => !e.pass)
    .map((e) => `${e.testCaseId}: expected "${e.expectedResult}", got "${e.actualResult}"`);

  const allPassed = evidence.length > 0 && evidence.every((e) => e.pass);
  const anyFailed = evidence.some((e) => !e.pass);

  const report: SyntheticReport = {
    reportId: `synth_report_${executionId}`,
    runId: executionId,
    playbookId: result.playbookId,
    playbookVersion: result.playbookVersion,
    environment: "locally-owned synthetic fixtures — no live targets",
    testCases,
    failedAssertions,
    cleanupStatus: result.cleanupCompleted ? "completed" : "not_completed",
    overallOutcome: result.overallOutcome,
    generatedAt: new Date(),
    syntheticLabel:
      "SYNTHETIC TEST REPORT — NOT A LIVE VULNERABILITY REPORT",
  };

  return report;
}

/**
 * Verify that a report is explicitly labelled as synthetic.
 */
export function isReportSynthetic(report: SyntheticReport): boolean {
  return (
    report.syntheticLabel ===
    "SYNTHETIC TEST REPORT — NOT A LIVE VULNERABILITY REPORT"
  );
}

/**
 * Generate a warning banner for any report output.
 */
export function getSyntheticReportWarning(): string {
  return "WARNING: This is a SYNTHETIC TEST REPORT. No live systems were tested. No real vulnerabilities were discovered. Do not submit to HackerOne or any bug bounty platform.";
}