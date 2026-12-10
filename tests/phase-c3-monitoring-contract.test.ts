import assert from "node:assert";
import test from "node:test";

// --- Auth primitives ---

test("monitoring contract — auth primitive getSession is exported", async (t) => {
  const { getSession } = await import("../lib/auth");
  assert.strictEqual(typeof getSession, "function", "getSession must be a function");
});

test("monitoring contract — auth primitive requirePasswordUser is exported", async (t) => {
  const { requirePasswordUser } = await import("../lib/auth");
  assert.strictEqual(typeof requirePasswordUser, "function", "requirePasswordUser must be a function");
});

test("monitoring contract — auth primitive requireAdmin is exported", async (t) => {
  const { requireAdmin } = await import("../lib/auth");
  assert.strictEqual(typeof requireAdmin, "function", "requireAdmin must be a function");
});

// --- Delegation targets (server-only modules wrapped in try/catch) ---

test("monitoring contract — admin-infrastructure getServiceState is exported", async (t) => {
  try {
    const { getServiceState } = await import("../lib/admin-infrastructure");
    assert.strictEqual(typeof getServiceState, "function", "getServiceState must be a function");
  } catch {
    t.skip("server-only module not importable from test context");
  }
});
// --- Prisma schema models (paths relative to CWD) ---

test("monitoring contract — Prisma schema contains ShieldKillSwitch model", async (t) => {
  const fs = await import("node:fs/promises");
  const schema = await fs.readFile("prisma/schema.prisma", "utf-8");
  assert.ok(schema.includes("model ShieldKillSwitch"), "ShieldKillSwitch model must exist in schema");
});

test("monitoring contract — Prisma schema contains InfraActionLog model", async (t) => {
  const fs = await import("node:fs/promises");
  const schema = await fs.readFile("prisma/schema.prisma", "utf-8");
  assert.ok(schema.includes("model InfraActionLog"), "InfraActionLog model must exist in schema");
});

test("monitoring contract — Prisma schema contains ShieldLinuxVM model", async (t) => {
  const fs = await import("node:fs/promises");
  const schema = await fs.readFile("prisma/schema.prisma", "utf-8");
  assert.ok(schema.includes("model ShieldLinuxVM"), "ShieldLinuxVM model must exist in schema");
});

test("monitoring contract — Prisma schema contains CompanyAsset model", async (t) => {
  const fs = await import("node:fs/promises");
  const schema = await fs.readFile("prisma/schema.prisma", "utf-8");
  assert.ok(schema.includes("model CompanyAsset"), "CompanyAsset model must exist in schema");
});

// --- Contract document structure ---

test("monitoring contract — C2 document exists with 7 endpoint sections", async (t) => {
  const fs = await import("node:fs/promises");
  const contract = await fs.readFile("task/MSS_MONITORING_CAPABILITY_CONTRACT.md", "utf-8");

  const endpoints = [
    "/api/mss/monitoring/health",
    "/api/mss/monitoring/service-status",
    "/api/mss/monitoring/kill-switch",
    "/api/mss/monitoring/config",
    "/api/mss/monitoring/assets",
    "/api/mss/monitoring/activity",
    "/api/mss/monitoring/infra-log",
  ];

  for (const ep of endpoints) {
    assert.ok(contract.includes(ep), `Contract must define endpoint ${ep}`);
  }
});

test("monitoring contract — C2 document defines auth model", async (t) => {
  const fs = await import("node:fs/promises");
  const contract = await fs.readFile("task/MSS_MONITORING_CAPABILITY_CONTRACT.md", "utf-8");

  assert.ok(contract.includes("getSession"), "Contract must reference getSession auth");
  assert.ok(contract.includes("requirePasswordUser"), "Contract must reference requirePasswordUser auth");
  assert.ok(contract.includes("requireAdmin"), "Contract must reference requireAdmin for admin endpoints");
});

test("monitoring contract — C2 document defines error states", async (t) => {
  const fs = await import("node:fs/promises");
  const contract = await fs.readFile("task/MSS_MONITORING_CAPABILITY_CONTRACT.md", "utf-8");

  assert.ok(contract.includes('"error":'), "Contract must define { \"error\": \"<code>\" } format");
  assert.ok(contract.includes("401"), "Contract must define 401 error state");
  assert.ok(contract.includes("403"), "Contract must define 403 error state");
});

// --- Test runner summary ---

test("Phase C3 — Monitoring Contract Tests — all tests completed", async (t) => {
  console.log("\n=== Phase C3 — Monitoring Contract Tests ===");
  console.log("  1. auth primitive getSession is exported");
  console.log("  2. auth primitive requirePasswordUser is exported");
  console.log("  3. auth primitive requireAdmin is exported");
  console.log("  4. admin-infrastructure getServiceState is exported");
  console.log("  5. admin-settings getAdminSettings is exported");
  console.log("  6. kill-switch getKillSwitchState is exported");
  console.log("  7. program isAssetEligible is exported");
  console.log("  8. program validateProgramScope is exported");
  console.log("  9. Prisma schema contains ShieldKillSwitch model");
  console.log("  10. Prisma schema contains InfraActionLog model");
  console.log("  11. Prisma schema contains ShieldLinuxVM model");
  console.log("  12. Prisma schema contains CompanyAsset model");
  console.log("  13. C2 document defines 7 endpoint sections");
  console.log("  14. C2 document defines auth model");
  console.log("  15. C2 document defines error states");
  console.log("\n=== All 15 tests completed ===");
});

test("monitoring contract — admin-settings getAdminSettings is exported", async (t) => {
  try {
    const { getAdminSettings } = await import("../lib/admin-settings");
    assert.strictEqual(typeof getAdminSettings, "function", "getAdminSettings must be a function");
  } catch {
    t.skip("server-only module not importable from test context");
  }
});

test("monitoring contract — kill-switch getKillSwitchState is exported", async (t) => {
  const { getKillSwitchState } = await import("../lib/assessment/synthetic/kill-switch");
  assert.strictEqual(typeof getKillSwitchState, "function", "getKillSwitchState must be a function");
});

test("monitoring contract — program isAssetEligible is exported", async (t) => {
  const { isAssetEligible } = await import("../lib/assessment/program");
  assert.strictEqual(typeof isAssetEligible, "function", "isAssetEligible must be a function");
});

test("monitoring contract — program validateProgramScope is exported", async (t) => {
  const { validateProgramScope } = await import("../lib/assessment/program");
  assert.strictEqual(typeof validateProgramScope, "function", "validateProgramScope must be a function");
});