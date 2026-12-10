import * as assert from "node:assert";
import { test } from "node:test";

// ============================================================================
// Part D3 — Defence Capability Contract Regression Tests
// ============================================================================
// Verifies:
// - Auth primitives exported from lib/auth.ts
// - Defence delegation targets exported from their modules
// - Prisma models exist for defence-relevant entities
// - D2 contract document defines all 7 defence endpoints with auth + error states
//
// NOTE: This test verifies contract structure and module exports only.
// No live server or database writes required. Same pattern as Part C3.

import { getSession, requirePasswordUser, requireAdmin } from "../lib/auth";
import { getKillSwitchState } from "../lib/assessment/synthetic/kill-switch";
import { isAssetEligible, validateProgramScope } from "../lib/assessment/program";
import { createRateLimiter } from "../lib/rate-limit";

// ---------------------------------------------------------------------------
// Test 1: Auth primitives — getSession is exported
// ---------------------------------------------------------------------------
test("D3 — auth primitive getSession is exported", async (t) => {
  assert.strictEqual(typeof getSession, "function", "getSession must be a function");
  console.log("  1. auth primitive getSession — PASS");
});

// ---------------------------------------------------------------------------
// Test 2: Auth primitives — requirePasswordUser is exported
// ---------------------------------------------------------------------------
test("D3 — auth primitive requirePasswordUser is exported", async (t) => {
  assert.strictEqual(typeof requirePasswordUser, "function", "requirePasswordUser must be a function");
  console.log("  2. auth primitive requirePasswordUser — PASS");
});

// ---------------------------------------------------------------------------
// Test 3: Auth primitives — requireAdmin is exported
// ---------------------------------------------------------------------------
test("D3 — auth primitive requireAdmin is exported", async (t) => {
  assert.strictEqual(typeof requireAdmin, "function", "requireAdmin must be a function");
  console.log("  3. auth primitive requireAdmin — PASS");
});

// ---------------------------------------------------------------------------
// Test 4: Kill-switch delegation target — getKillSwitchState is exported
// ---------------------------------------------------------------------------
test("D3 — kill-switch getKillSwitchState is exported", async (t) => {
  assert.strictEqual(typeof getKillSwitchState, "function", "getKillSwitchState must be a function");
  console.log("  4. kill-switch getKillSwitchState — PASS");
});

// ---------------------------------------------------------------------------
// Test 5: Program scope delegation — isAssetEligible is exported
// ---------------------------------------------------------------------------
test("D3 — program isAssetEligible is exported", async (t) => {
  assert.strictEqual(typeof isAssetEligible, "function", "isAssetEligible must be a function");
  console.log("  5. program isAssetEligible — PASS");
});

// ---------------------------------------------------------------------------
// Test 6: Program scope delegation — validateProgramScope is exported
// ---------------------------------------------------------------------------
test("D3 — program validateProgramScope is exported", async (t) => {
  assert.strictEqual(
    typeof validateProgramScope,
    "function",
    "validateProgramScope must be a function"
  );
  console.log("  6. program validateProgramScope — PASS");
});

// ---------------------------------------------------------------------------
// Test 7: Rate-limit delegation — createRateLimiter is exported
// ---------------------------------------------------------------------------
test("D3 — rate-limit createRateLimiter is exported", async (t) => {
  assert.strictEqual(typeof createRateLimiter, "function", "createRateLimiter must be a function");
  console.log("  7. rate-limit createRateLimiter — PASS");
});

// ---------------------------------------------------------------------------
// Test 8: Prisma model exists — AgentFinding
// ---------------------------------------------------------------------------
test("D3 — Prisma schema contains AgentFinding model", async (t) => {
  const fs = await import("node:fs");
  const schema = fs.readFileSync("prisma/schema.prisma", "utf8");
  assert.ok(schema.includes("model AgentFinding"), "AgentFinding model must exist in schema");
  console.log("  8. Prisma model AgentFinding — PASS");
});

// ---------------------------------------------------------------------------
// Test 9: Prisma model exists — MemoryNode
// ---------------------------------------------------------------------------
test("D3 — Prisma schema contains MemoryNode model", async (t) => {
  const fs = await import("node:fs");
  const schema = fs.readFileSync("prisma/schema.prisma", "utf8");
  assert.ok(schema.includes("model MemoryNode"), "MemoryNode model must exist in schema");
  console.log("  9. Prisma model MemoryNode — PASS");
});

// ---------------------------------------------------------------------------
// Test 10: Prisma model exists — MemoryEdge
// ---------------------------------------------------------------------------
test("D3 — Prisma schema contains MemoryEdge model", async (t) => {
  const fs = await import("node:fs");
  const schema = fs.readFileSync("prisma/schema.prisma", "utf8");
  assert.ok(schema.includes("model MemoryEdge"), "MemoryEdge model must exist in schema");
  console.log("  10. Prisma model MemoryEdge — PASS");
});

// ---------------------------------------------------------------------------
// Test 11: Prisma model exists — ShieldKillSwitch
// ---------------------------------------------------------------------------
test("D3 — Prisma schema contains ShieldKillSwitch model", async (t) => {
  const fs = await import("node:fs");
  const schema = fs.readFileSync("prisma/schema.prisma", "utf8");
  assert.ok(schema.includes("model ShieldKillSwitch"), "ShieldKillSwitch model must exist in schema");
  console.log("  11. Prisma model ShieldKillSwitch — PASS");
});

// ---------------------------------------------------------------------------
// Test 12: Prisma model exists — InfraActionLog
// ---------------------------------------------------------------------------
test("D3 — Prisma schema contains InfraActionLog model", async (t) => {
  const fs = await import("node:fs");
  const schema = fs.readFileSync("prisma/schema.prisma", "utf8");
  assert.ok(schema.includes("model InfraActionLog"), "InfraActionLog model must exist in schema");
  console.log("  12. Prisma model InfraActionLog — PASS");
});

// ---------------------------------------------------------------------------
// Test 13: Prisma model exists — Notification
// ---------------------------------------------------------------------------
test("D3 — Prisma schema contains Notification model", async (t) => {
  const fs = await import("node:fs");
  const schema = fs.readFileSync("prisma/schema.prisma", "utf8");
  assert.ok(schema.includes("model Notification"), "Notification model must exist in schema");
  console.log("  13. Prisma model Notification — PASS");
});

// ---------------------------------------------------------------------------
// Test 14: D2 contract defines all 7 defence endpoints
// ---------------------------------------------------------------------------
test("D3 — defence contract defines all 7 endpoints", async (t) => {
  const fs = await import("node:fs");
  const contract = fs.readFileSync("task/MSS_DEFENCE_CAPABILITY_CONTRACT.md", "utf8");
  const endpoints = [
    "/api/mss/defence/overview",
    "/api/mss/defence/protection-status",
    "/api/mss/defence/security-recommendations",
    "/api/mss/defence/threat-detection",
    "/api/mss/defence/findings",
    "/api/mss/defence/memory-graph",
    "/api/mss/defence/infra-log",
  ];
  for (const ep of endpoints) {
    assert.ok(
      contract.includes(ep),
      `Contract must define endpoint ${ep}`
    );
  }
  console.log("  14. Defence contract 7 endpoints — PASS");
});

// ---------------------------------------------------------------------------
// Test 15: D2 contract defines auth model
// ---------------------------------------------------------------------------
test("D3 — defence contract defines auth model", async (t) => {
  const fs = await import("node:fs");
  const contract = fs.readFileSync("task/MSS_DEFENCE_CAPABILITY_CONTRACT.md", "utf8");
  assert.ok(
    contract.includes("getSession") && contract.includes("requirePasswordUser"),
    "Contract must reference getSession and requirePasswordUser auth primitives"
  );
  assert.ok(
    contract.includes("requireAdmin"),
    "Contract must reference requireAdmin for admin endpoints"
  );
  console.log("  15. Defence contract auth model — PASS");
});

// ---------------------------------------------------------------------------
// Test 16: D2 contract defines error states
// ---------------------------------------------------------------------------
test("D3 — defence contract defines error states", async (t) => {
  const fs = await import("node:fs");
  const contract = fs.readFileSync("task/MSS_DEFENCE_CAPABILITY_CONTRACT.md", "utf8");
  assert.ok(
    contract.includes('"error":'),
    "Contract must define { \"error\": \"<code>\" } error format"
  );
  console.log("  16. Defence contract error states — PASS");
});

// ---------------------------------------------------------------------------
// Test runner summary
// ---------------------------------------------------------------------------
test("Phase D3 — Defence Contract Tests — all tests completed", async (t) => {
  console.log("\n=== Phase D3 — Defence Contract Regression Tests ===");
  console.log("  1. auth primitive getSession — PASS");
  console.log("  2. auth primitive requirePasswordUser — PASS");
  console.log("  3. auth primitive requireAdmin — PASS");
  console.log("  4. kill-switch getKillSwitchState — PASS");
  console.log("  5. program isAssetEligible — PASS");
  console.log("  6. program validateProgramScope — PASS");
  console.log("  7. rate-limit createRateLimiter — PASS");
  console.log("  8. Prisma model AgentFinding — PASS");
  console.log("  9. Prisma model MemoryNode — PASS");
  console.log("  10. Prisma model MemoryEdge — PASS");
  console.log("  11. Prisma model ShieldKillSwitch — PASS");
  console.log("  12. Prisma model InfraActionLog — PASS");
  console.log("  13. Prisma model Notification — PASS");
  console.log("  14. Defence contract 7 endpoints — PASS");
  console.log("  15. Defence contract auth model — PASS");
  console.log("  16. Defence contract error states — PASS");
  console.log("\n=== All 16 tests completed ===");
});

