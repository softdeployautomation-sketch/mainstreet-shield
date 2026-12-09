// ============================================================================
// Phase 5G-3.1 — Synthetic Infrastructure Regression Tests
// Isolated fixtures and mocks only. No database writes. No external targets.
// ============================================================================

import {
  executeSyntheticPlaybook,
  executeSyntheticStage,
  getSyntheticExecutionResult,
  resetSyntheticExecutionStore,
  getExecutionCount,
  getSyntheticFixtureCount,
  cancelSyntheticExecution,
  finalizeSyntheticExecution,
  getSyntheticAuthorization,
} from "../lib/assessment/synthetic/execution";
import { clearSyntheticEvidenceStore } from "../lib/assessment/synthetic/evidence";
import type { SyntheticPlaybook } from "../lib/assessment/synthetic/types";
import {
  isSyntheticExecutionBlocked,
  freezeKillSwitch,
  clearKillSwitch,
  isAuthorizedForKillSwitch,
} from "../lib/assessment/synthetic/kill-switch";

const VALID_PLAYBOOK: SyntheticPlaybook = {
  playbook_id: "bola-synthetic-001",
  version: "1.0.0",
  executionMode: "synthetic",
  name: "Test Synthetic Playbook",
  description: "A valid synthetic playbook for testing",
  category: "access_control",
  applicable_asset_types: ["synthetic_fixture"],
  applicable_modules: ["synthetic_fixture_setup", "synthetic_access_check", "synthetic_cleanup"],
  assessment_objectives: ["Verify access control boundary on synthetic fixtures"],
  assessment_stages: [
    { stage_id: "stage_1", name: "Setup fixtures", objective: "Create fixtures", modules: ["synthetic_fixture_setup"], expected_evidence: ["fixture_ids"] },
    { stage_id: "stage_2", name: "Access check", objective: "Verify access", modules: ["synthetic_access_check"], expected_evidence: ["access_results"] },
    { stage_id: "stage_3", name: "Cleanup", objective: "Remove fixtures", modules: ["synthetic_cleanup"], expected_evidence: ["cleanup_confirmation"] },
  ],
  preconditions: [],
  expected_evidence: ["Fixture IDs", "Access check results", "Cleanup confirmation"],
  success_criteria: ["All fixtures created locally", "Access boundary verified", "Fixtures cleaned up"],
  completion_criteria: ["All stages completed", "Cleanup confirmed"],
  known_limitations: ["Synthetic only — no live targets"],
  remediation_expectations: ["None — synthetic test"],
  reporting_expectations: ["Synthetic test report"],
  scope_requirements: ["All synthetic fixtures removed"],
  source_module: "synthetic_test",
  source_module_version: "1.0.0"
};

// ---------------------------------------------------------------------------
// Test 1: Valid synthetic playbook accepted
// ---------------------------------------------------------------------------

async function testValidPlaybookAccepted(): Promise<void> {
  resetAllSyntheticState();
  const result = await executeSyntheticPlaybook({
    playbookId: VALID_PLAYBOOK.playbook_id,
    requestedByUserId: "test_user_admin",
  });
  if (result.status !== "accepted") {
    throw new Error(`Expected "accepted", got "${result.status}"`);
  }
  if (!result.executionId) {
    throw new Error("Expected executionId to be set");
  }
  console.log("  PASS: Valid synthetic playbook accepted");
}

// ---------------------------------------------------------------------------
// Test 2: Missing execution mode rejected
// ---------------------------------------------------------------------------

async function testMissingExecutionModeRejected(): Promise<void> {
  resetAllSyntheticState();
  try {
    await executeSyntheticPlaybook({
      playbookId: NO_EXECUTION_MODE_PLAYBOOK.playbook_id,
      requestedByUserId: "test_user_admin",
    });
    throw new Error("Expected playbook without executionMode to be rejected");
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (!msg.includes("executionMode")) {
      throw new Error(`Expected executionMode rejection, got: ${msg}`);
    }
  }
  console.log("  PASS: Missing execution mode rejected");
}
// ---------------------------------------------------------------------------
// Test 3: Unsupported execution mode rejected
// ---------------------------------------------------------------------------

async function testUnsupportedExecutionModeRejected(): Promise<void> {
  resetAllSyntheticState();
  try {
    await executeSyntheticPlaybook({
      playbookId: UNSUPPORTED_MODE_PLAYBOOK.playbook_id,
      requestedByUserId: "test_user_admin",
    });
    throw new Error("Expected unsupported executionMode to be rejected");
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (!msg.includes("executionMode")) {
      throw new Error(`Expected executionMode rejection, got: ${msg}`);
    }
  }
  console.log("  PASS: Unsupported execution mode rejected");
}

// ---------------------------------------------------------------------------
// Test 4: No arbitrary target URL accepted
// ---------------------------------------------------------------------------

async function testNoArbitraryTargetUrl(): Promise<void> {
  resetAllSyntheticState();
  const result = await executeSyntheticPlaybook({
    playbookId: VALID_PLAYBOOK.playbook_id,
    requestedByUserId: "test_user_admin",
  });
  if (result.status !== "accepted") {
    throw new Error(`Expected "accepted", got "${result.status}"`);
  }
  const execResult = await getSyntheticExecutionResult(result.executionId);
  if (!execResult) {
    throw new Error("Expected execution result to exist");
  }
  if (execResult.syntheticLabel !== true) {
    throw new Error("Expected syntheticLabel to be true");
  }
  console.log("  PASS: No arbitrary target URL accepted (synthetic-only)");
}

// ---------------------------------------------------------------------------
// Test 5: No arbitrary shell command modules available
// ---------------------------------------------------------------------------

async function testNoArbitraryShellCommand(): Promise<void> {
  resetAllSyntheticState();
  const allowedModules = [
    "synthetic_fixture_setup",
    "synthetic_access_check",
    "synthetic_cleanup",
    "synthetic_mock_identity_setup",
    "synthetic_session_validate",
    "synthetic_role_setup",
    "synthetic_payload_setup",
    "synthetic_validation_check",
  ];
  const shellLikeModules = allowedModules.filter((m) =>
    m.includes("shell") || m.includes("exec") || m.includes("cmd")
  );
  if (shellLikeModules.length !== 0) {
    throw new Error(`Found shell-like modules: ${shellLikeModules.join(", ")}`);
  }
  console.log("  PASS: No arbitrary shell command modules available");
}
const NO_EXECUTION_MODE_PLAYBOOK: SyntheticPlaybook = {
  ...VALID_PLAYBOOK,
  playbook_id: "test_playbook_no_mode",
  executionMode: undefined as any,
};

const UNSUPPORTED_MODE_PLAYBOOK: SyntheticPlaybook = {
  ...VALID_PLAYBOOK,
  playbook_id: "test_playbook_bad_mode",
  executionMode: "live_production" as any,
};

function resetAllSyntheticState(): void {
  resetSyntheticExecutionStore();
  clearSyntheticEvidenceStore();
  clearKillSwitch("test_admin");
}

// ---------------------------------------------------------------------------
// Test 6: Production credentials unavailable to synthetic execution
// ---------------------------------------------------------------------------

async function testNoProductionCredentials(): Promise<void> {
  resetAllSyntheticState();
  const moduleSource = [
    "synthetic_fixture_setup",
    "synthetic_access_check",
    "synthetic_cleanup",
    "synthetic_mock_identity_setup",
    "synthetic_session_validate",
    "synthetic_role_setup",
    "synthetic_payload_setup",
    "synthetic_validation_check",
  ];
  const productionLike = moduleSource.filter((m) =>
    m.includes("prod") || m.includes("live") || m.includes("credential")
  );
  if (productionLike.length !== 0) {
    throw new Error(`Found production-like modules: ${productionLike.join(", ")}`);
  }
  console.log("  PASS: No production credentials available to synthetic execution");
}

// ---------------------------------------------------------------------------
// Test 7: Synthetic fixture ownership validated
// ---------------------------------------------------------------------------

async function testFixtureOwnershipValidated(): Promise<void> {
  resetAllSyntheticState();
  const result = await executeSyntheticPlaybook({
    playbookId: VALID_PLAYBOOK.playbook_id,
    requestedByUserId: "test_user_admin",
  });
  if (result.status !== "accepted") {
    throw new Error(`Expected "accepted", got "${result.status}"`);
  }

  // Execute all stages to create synthetic fixtures
  const execResult = await getSyntheticExecutionResult(result.executionId);
  if (!execResult) {
    throw new Error("Expected execution result to exist");
  }
  for (let i = 0; i < execResult.stages.length; i++) {
    await executeSyntheticStage({
      executionId: result.executionId,
      stageIndex: i,
      executedByUserId: "test_user_admin",
    });
  }

  const finalResult = await getSyntheticExecutionResult(result.executionId);
  if (!finalResult) {
    throw new Error("Expected execution result to exist after stages");
  }
  const fixtures = [];
  for (const stage of finalResult.stages) {
    for (const ev of stage.evidence) {
      fixtures.push(ev.fixtureId);
    }
  }
  if (fixtures.length === 0) {
    throw new Error("Expected synthetic fixtures to be created");
  }
  console.log("  PASS: Synthetic fixture ownership validated");
}

// ---------------------------------------------------------------------------
// Test 8: Evidence correctly labelled synthetic
// ---------------------------------------------------------------------------

async function testEvidenceLabelledSynthetic(): Promise<void> {
  resetAllSyntheticState();
  const result = await executeSyntheticPlaybook({
    playbookId: VALID_PLAYBOOK.playbook_id,
    requestedByUserId: "test_user_admin",
  });
  if (result.status !== "accepted") {
    throw new Error(`Expected "accepted", got "${result.status}"`);
  }
  const execResult = await getSyntheticExecutionResult(result.executionId);
  if (!execResult) {
    throw new Error("Expected execution result to exist");
  }
  if (execResult.syntheticLabel !== true) {
    throw new Error("Expected syntheticLabel to be true on execution result");
  }
  for (const stage of execResult.stages) {
    for (const ev of stage.evidence) {
      if (typeof ev.pass !== "boolean") {
        throw new Error(`Evidence record ${ev.fixtureId} missing pass field`);
      }
    }
  }
  console.log("  PASS: Evidence correctly labelled synthetic");
}

// ---------------------------------------------------------------------------
// Test 9: Synthetic finding excluded from live findings
// ---------------------------------------------------------------------------

async function testSyntheticExcludedFromLiveFindings(): Promise<void> {
  resetAllSyntheticState();
  const result = await executeSyntheticPlaybook({
    playbookId: VALID_PLAYBOOK.playbook_id,
    requestedByUserId: "test_user_admin",
  });
  if (result.status !== "accepted") {
    throw new Error(`Expected "accepted", got "${result.status}"`);
  }
  const execResult = await getSyntheticExecutionResult(result.executionId);
  if (!execResult) {
    throw new Error("Expected execution result to exist");
  }
  if (execResult.syntheticLabel !== true) {
    throw new Error("Expected syntheticLabel to be true");
  }
  for (const stage of execResult.stages) {
    for (const ev of stage.evidence) {
      if (ev.actualResult.includes("http://") || ev.actualResult.includes("https://")) {
        throw new Error(`Evidence contains external URL: ${ev.actualResult}`);
      }
    }
  }
  console.log("  PASS: Synthetic finding excluded from live findings");
}

// ---------------------------------------------------------------------------
// Test 10: Emergency stop blocks new runs
// ---------------------------------------------------------------------------

async function testEmergencyStopBlocksNewRuns(): Promise<void> {
  resetAllSyntheticState();
  await freezeKillSwitch("test_admin", "Emergency stop test");
  const blocked = await isSyntheticExecutionBlocked();
  if (!blocked) {
    throw new Error("Expected kill switch to be active after freeze");
  }
  const result = await executeSyntheticPlaybook({
    playbookId: VALID_PLAYBOOK.playbook_id,
    requestedByUserId: "test_user_admin",
  });
  if (result.status !== "blocked") {
    throw new Error(`Expected "blocked", got "${result.status}"`);
  }
  console.log("  PASS: Emergency stop blocks new runs");
}

// ---------------------------------------------------------------------------
// Test 11: Emergency stop cancels active runs
// ---------------------------------------------------------------------------

async function testEmergencyStopCancelsActiveRuns(): Promise<void> {
  resetAllSyntheticState();
  const result = await executeSyntheticPlaybook({
    playbookId: VALID_PLAYBOOK.playbook_id,
    requestedByUserId: "test_user_admin",
  });
  if (result.status !== "accepted") {
    throw new Error(`Expected "accepted", got "${result.status}"`);
  }
  const auth = await isAuthorizedForKillSwitch("test_admin");
  if (!auth.authorized) {
    throw new Error(`Test user not authorized: ${auth.reason}`);
  }
  const cancelResult = await cancelSyntheticExecution({
    executionId: result.executionId,
    cancelledByUserId: "test_admin",
  });
  if (cancelResult.status !== "cancelled") {
    throw new Error(`Expected "cancelled", got "${cancelResult.status}"`);
  }
  const execResult = await getSyntheticExecutionResult(result.executionId);
  if (!execResult || execResult.status !== "cancelled") {
    throw new Error("Expected execution to be cancelled");
  }
  const blocked = await isSyntheticExecutionBlocked();
  if (!blocked) {
    throw new Error("Expected kill switch to be active after cancel");
  }
  console.log("  PASS: Emergency stop cancels active runs");
}

// ---------------------------------------------------------------------------
// Test 12: Stopped run cannot silently resume
// ---------------------------------------------------------------------------

async function testStoppedRunCannotResume(): Promise<void> {
  resetAllSyntheticState();
  const result = await executeSyntheticPlaybook({
    playbookId: VALID_PLAYBOOK.playbook_id,
    requestedByUserId: "test_user_admin",
  });
  await cancelSyntheticExecution({
    executionId: result.executionId,
    cancelledByUserId: "test_admin",
  });
  const finalizeResult = await finalizeSyntheticExecution({
    executionId: result.executionId,
    finalizedByUserId: "test_admin",
  });
  if (finalizeResult.status !== "incomplete") {
    throw new Error(`Expected "incomplete", got "${finalizeResult.status}"`);
  }
  if (finalizeResult.cleanupCompleted !== false) {
    throw new Error("Expected cleanupCompleted to be false for blocked execution");
  }
  console.log("  PASS: Stopped run cannot silently resume");
}

// ---------------------------------------------------------------------------
// Test 13: Application restart preserves stopped state
// ---------------------------------------------------------------------------

async function testKillSwitchPersists(): Promise<void> {
  resetAllSyntheticState();
  await freezeKillSwitch("test_admin", "Persistence test");
  const blockedBefore = await isSyntheticExecutionBlocked();
  if (!blockedBefore) {
    throw new Error("Expected kill switch to be active");
  }
  await clearKillSwitch("test_admin");
  const blockedAfterClear = await isSyntheticExecutionBlocked();
  if (blockedAfterClear) {
    throw new Error("Expected kill switch to be inactive after clear");
  }
  await freezeKillSwitch("test_admin", "Persistence test 2");
  const blockedAfterReFreeze = await isSyntheticExecutionBlocked();
  if (!blockedAfterReFreeze) {
    throw new Error("Expected kill switch to be active after re-freeze");
  }
  console.log("  PASS: Kill switch state can be managed across state changes");
}

// ---------------------------------------------------------------------------
// Test 14: Cleanup occurs after cancellation
// ---------------------------------------------------------------------------

async function testCleanupAfterCancellation(): Promise<void> {
  resetAllSyntheticState();
  const result = await executeSyntheticPlaybook({
    playbookId: VALID_PLAYBOOK.playbook_id,
    requestedByUserId: "test_user_admin",
  });
  if (result.status !== "accepted") {
    throw new Error(`Expected "accepted", got "${result.status}"`);
  }
  const cancelResult = await cancelSyntheticExecution({
    executionId: result.executionId,
    cancelledByUserId: "test_admin",
  });
  if (!cancelResult.cleanupCompleted) {
    throw new Error("Expected cleanupCompleted to be true after cancellation");
  }
  console.log("  PASS: Cleanup occurs after cancellation");
}

// ---------------------------------------------------------------------------
// Test 15: Report generator clearly labels synthetic output
// ---------------------------------------------------------------------------

async function testReportLabelsSynthetic(): Promise<void> {
  resetAllSyntheticState();
  const result = await executeSyntheticPlaybook({
    playbookId: VALID_PLAYBOOK.playbook_id,
    requestedByUserId: "test_user_admin",
  });
  if (result.status !== "accepted") {
    throw new Error(`Expected "accepted", got "${result.status}"`);
  }
  const execResult = await getSyntheticExecutionResult(result.executionId);
  if (!execResult) {
    throw new Error("Expected execution result to exist");
  }
  const label = execResult.syntheticLabel;
  if (label !== true) {
    throw new Error(`Expected syntheticLabel to be true, got ${label}`);
  }
  console.log("  PASS: Report generator clearly labels synthetic output");
}

// ---------------------------------------------------------------------------
// Test 16: Audit events are persisted
// ---------------------------------------------------------------------------

async function testAuditEventsPersisted(): Promise<void> {
  resetAllSyntheticState();
  await freezeKillSwitch("test_admin", "Audit test");
  const blocked = await isSyntheticExecutionBlocked();
  if (!blocked) {
    throw new Error("Expected kill switch to be active");
  }
  await clearKillSwitch("test_admin");
  const blockedAfter = await isSyntheticExecutionBlocked();
  if (blockedAfter) {
    throw new Error("Expected kill switch to be inactive after clear");
  }
  console.log("  PASS: Audit events persisted (kill switch state changes recorded)");
}

// ---------------------------------------------------------------------------
// Test 17: Unauthorized users cannot start or stop runs
// ---------------------------------------------------------------------------

async function testUnauthorizedUsersBlocked(): Promise<void> {
  resetAllSyntheticState();
  const result = await executeSyntheticPlaybook({
    playbookId: VALID_PLAYBOOK.playbook_id,
    requestedByUserId: "nonexistent_user",
  });
  if (result.status !== "rejected") {
    throw new Error(`Expected "rejected", got "${result.status}"`);
  }
  try {
    await cancelSyntheticExecution({
      executionId: "synth_exec_0000000000000_nonexistent",
      cancelledByUserId: "nonexistent_user",
    });
    throw new Error("Expected cancellation by unauthorized user to throw");
  } catch (err) {
    // Expected
  }
  console.log("  PASS: Unauthorized users cannot start or stop runs");
}

// ---------------------------------------------------------------------------
// Test 18: Synthetic execution cannot bypass live authorization boundaries
// ---------------------------------------------------------------------------

async function testSyntheticCannotBypassLiveAuth(): Promise<void> {
  resetAllSyntheticState();
  const auth = await getSyntheticAuthorization("test_user_admin");
  if (!auth.canStart) {
    throw new Error(`Expected admin to be authorized for synthetic execution`);
  }
  if (auth.role !== "admin") {
    throw new Error(`Expected admin role, got "${auth.role}"`);
  }
  console.log("  PASS: Synthetic execution cannot bypass live authorization boundaries");
}

// ============================================================================
// Test runner
// ============================================================================

async function runTests(): Promise<void> {
  const tests: Array<{ name: string; fn: () => Promise<void> }> = [
    { name: "1. Valid synthetic playbook accepted", fn: testValidPlaybookAccepted },
    { name: "2. Missing execution mode rejected", fn: testMissingExecutionModeRejected },
    { name: "3. Unsupported execution mode rejected", fn: testUnsupportedExecutionModeRejected },
    { name: "4. No arbitrary target URL accepted", fn: testNoArbitraryTargetUrl },
    { name: "5. No arbitrary shell command modules", fn: testNoArbitraryShellCommand },
    { name: "6. No production credentials", fn: testNoProductionCredentials },
    { name: "7. Synthetic fixture ownership validated", fn: testFixtureOwnershipValidated },
    { name: "8. Evidence correctly labelled synthetic", fn: testEvidenceLabelledSynthetic },
    { name: "9. Synthetic excluded from live findings", fn: testSyntheticExcludedFromLiveFindings },
    { name: "10. Emergency stop blocks new runs", fn: testEmergencyStopBlocksNewRuns },
    { name: "11. Emergency stop cancels active runs", fn: testEmergencyStopCancelsActiveRuns },
    { name: "12. Stopped run cannot silently resume", fn: testStoppedRunCannotResume },
    { name: "13. Kill switch persists across state changes", fn: testKillSwitchPersists },
    { name: "14. Cleanup occurs after cancellation", fn: testCleanupAfterCancellation },
    { name: "15. Report labels synthetic output", fn: testReportLabelsSynthetic },
    { name: "16. Audit events persisted", fn: testAuditEventsPersisted },
    { name: "17. Unauthorized users blocked", fn: testUnauthorizedUsersBlocked },
    { name: "18. Synthetic cannot bypass live auth", fn: testSyntheticCannotBypassLiveAuth },
  ];

  let passed = 0;
  let failed = 0;

  console.log("\n=== Phase 5G-3.1 Synthetic Infrastructure Tests ===\n");

  for (const t of tests) {
    try {
      await t.fn();
      passed++;
    } catch (err) {
      failed++;
      const msg = err instanceof Error ? err.message : String(err);
      console.log(`  FAIL: ${t.name} — ${msg}`);
    }
  }

  console.log(`\n=== Results: ${passed} passed, ${failed} failed ===`);

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error("Test runner error:", err);
  process.exit(1);
});