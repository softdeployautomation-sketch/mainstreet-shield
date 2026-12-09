// ---------------------------------------------------------------------------
// Synthetic execution types (Phase 5G-3.1)
// All types in this module are exclusively for synthetic, locally-owned
// test fixtures. None of these types accept live targets, arbitrary URLs,
// or shell commands.
// ---------------------------------------------------------------------------

export interface SyntheticPlaybook {
  playbook_id: string;
  name: string;
  version: string;
  category: string;
  description: string;
  executionMode: "synthetic";
  applicable_asset_types: string[];
  preconditions: string[];
  scope_requirements: string[];
  assessment_objectives: string[];
  assessment_stages: Array<{
    stage_id: string;
    name: string;
    objective: string;
    modules: string[];
    expected_evidence: string[];
  }>;
  applicable_modules: string[];
  expected_evidence: string[];
  success_criteria: string[];
  completion_criteria: string[];
  known_limitations: string[];
  remediation_expectations: string[];
  reporting_expectations: string[];
  source_module: string;
  source_module_version: string;
}

export interface SyntheticFixture {
  id: string;
  name: string;
  type: string;
  owner: string;
  data: Record<string, unknown>;
  createdAt: Date;
}

export interface SyntheticExecutionResult {
  executionId: string;
  playbookId: string;
  playbookVersion: string;
  status: "pending" | "running" | "completed" | "failed" | "cancelled" | "blocked";
  startedAt: Date;
  endedAt?: Date;
  stages: Array<{
    stageId: string;
    stageName: string;
    status: "pending" | "running" | "completed" | "failed" | "skipped";
    startedAt?: Date;
    endedAt?: Date;
    evidence: Array<{
      fixtureId: string;
      testCaseId: string;
      expectedResult: string;
      actualResult: string;
      pass: boolean;
      timestamp: Date;
      logs: string[];
      validationExplanation: string;
    }>;
    error?: string;
  }>;
  overallOutcome: "pass" | "fail" | "incomplete";
  cleanupCompleted: boolean;
  syntheticLabel: true;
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
  syntheticLabel: "SYNTHETIC TEST REPORT — NOT A LIVE VULNERABILITY REPORT";
}

export interface KillSwitchState {
  id: string;
  frozen: boolean;
  reason?: string;
  frozenBy?: string;
  frozenAt?: Date;
  updatedAt: Date;
}

export interface SyntheticAuthorization {
  userId: string;
  role: string;
  canStart: boolean;
  canStop: boolean;
  reason?: string;
}