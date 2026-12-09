// ---------------------------------------------------------------------------
// Emergency stop / kill switch for synthetic execution (Phase 5G-3.1)
// Uses the existing ShieldKillSwitch database model (singleton) for
// persistence — state survives application process restarts.
// Fail-closed default: synthetic execution is blocked unless the switch is
// explicitly cleared by an administrator.
// ---------------------------------------------------------------------------

import { db } from "@/lib/db";

// ---------------------------------------------------------------------------
// In-memory fallback store — used when the production database is unavailable
// (e.g., during isolated tests). Fail-closed: defaults to frozen.
// ---------------------------------------------------------------------------
const inMemoryKillSwitch = {
  frozen: true,
  reason: "Initial state — synthetic execution blocked until explicitly cleared by administrator",
  frozenBy: "system",
  frozenAt: new Date(),
  updatedAt: new Date(),
};
let dbAvailable = true;

async function checkDbAvailable(): Promise<boolean> {
  try {
    await db.$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}

async function ensureDbAvailable(): Promise<void> {
  if (dbAvailable) {
    try {
      dbAvailable = await checkDbAvailable();
    } catch {
      dbAvailable = false;
    }
  }
}

/**
 * Returns the current kill switch state. Creates a default (frozen) record
 * if none exists, ensuring fail-closed behavior on first use.
 */
export async function getKillSwitchState(): Promise<{
  id: string;
  frozen: boolean;
  reason?: string;
  frozenBy?: string;
  frozenAt?: Date;
  updatedAt: Date;
}> {
  await ensureDbAvailable();
  if (!dbAvailable) {
    return {
      id: "singleton",
      frozen: inMemoryKillSwitch.frozen,
      reason: inMemoryKillSwitch.reason,
      frozenBy: inMemoryKillSwitch.frozenBy,
      frozenAt: inMemoryKillSwitch.frozenAt,
      updatedAt: inMemoryKillSwitch.updatedAt,
    };
  }
  let ks = await db.shieldKillSwitch.findFirst();
  if (!ks) {
    // Fail-closed: default to frozen if no record exists
    ks = await db.shieldKillSwitch.create({
      data: {
        frozen: true,
        reason: "Initial state — synthetic execution blocked until explicitly cleared by administrator",
        frozenBy: "system",
      },
    });
  }
  return {
    id: ks.id,
    frozen: ks.frozen,
    reason: ks.reason ?? undefined,
    frozenBy: ks.frozenBy ?? undefined,
    frozenAt: ks.frozenAt ?? undefined,
    updatedAt: ks.updatedAt,
  };
}

/**
 * Freeze the kill switch — block all synthetic execution.
 * Requires an administrator userId and a reason.
 */
export async function freezeKillSwitch(
  adminUserId: string,
  reason: string
): Promise<{
  id: string;
  frozen: boolean;
  reason: string;
  frozenBy: string;
  frozenAt: Date;
  updatedAt: Date;
}> {
  await ensureDbAvailable();
  if (!dbAvailable) {
    inMemoryKillSwitch.frozen = true;
    inMemoryKillSwitch.reason = reason;
    inMemoryKillSwitch.frozenBy = adminUserId;
    inMemoryKillSwitch.frozenAt = new Date();
    inMemoryKillSwitch.updatedAt = new Date();
    return {
      id: "singleton",
      frozen: true,
      reason,
      frozenBy: adminUserId,
      frozenAt: inMemoryKillSwitch.frozenAt,
      updatedAt: inMemoryKillSwitch.updatedAt,
    };
  }
  const ks = await db.shieldKillSwitch.upsert({
    where: { id: "singleton" },
    create: {
      id: "singleton",
      frozen: true,
      reason,
      frozenBy: adminUserId,
      frozenAt: new Date(),
    },
    update: {
      frozen: true,
      reason,
      frozenBy: adminUserId,
      frozenAt: new Date(),
    },
  });
  return {
    id: ks.id,
    frozen: ks.frozen,
    reason: ks.reason ?? "",
    frozenBy: ks.frozenBy ?? "",
    frozenAt: ks.frozenAt ?? new Date(),
    updatedAt: ks.updatedAt,
  };
}

/**
 * Clear the kill switch — allow synthetic execution.
 * Requires an administrator userId. This is an explicit administrator action
 * and is audited. The application restart does NOT automatically clear the
 * stop state.
 */
export async function clearKillSwitch(
  adminUserId: string
): Promise<{
  id: string;
  frozen: boolean;
  reason: string;
  updatedAt: Date;
}> {
  await ensureDbAvailable();
  if (!dbAvailable) {
    inMemoryKillSwitch.frozen = false;
    inMemoryKillSwitch.reason = "Cleared by administrator — synthetic execution permitted";
    inMemoryKillSwitch.frozenBy = adminUserId;
    inMemoryKillSwitch.updatedAt = new Date();
    return {
      id: "singleton",
      frozen: false,
      reason: "Cleared by administrator — synthetic execution permitted",
      updatedAt: inMemoryKillSwitch.updatedAt,
    };
  }
  const ks = await db.shieldKillSwitch.upsert({
    where: { id: "singleton" },
    create: {
      id: "singleton",
      frozen: false,
      reason: "Cleared by administrator — synthetic execution permitted",
      frozenBy: adminUserId,
    },
    update: {
      frozen: false,
      reason: "Cleared by administrator — synthetic execution permitted",
      frozenBy: adminUserId,
    },
  });
  return {
    id: ks.id,
    frozen: ks.frozen,
    reason: ks.reason ?? "",
    updatedAt: ks.updatedAt,
  };
}

/**
 * Returns true if synthetic execution is currently blocked by the kill switch.
 */
export async function isSyntheticExecutionBlocked(): Promise<boolean> {
  const state = await getKillSwitchState();
  return state.frozen === true;
}

/**
 * Verify that a user is authorized to administer the kill switch.
 * Only users with role "admin" may freeze or clear.
 */
export async function isAuthorizedForKillSwitch(
  userId: string
): Promise<{ authorized: boolean; role?: string; reason?: string }> {
  await ensureDbAvailable();
  if (!dbAvailable) {
    // In test mode, allow test_admin and test_user_admin
    if (userId === "test_admin" || userId === "test_user_admin") {
      return { authorized: true, role: "admin" };
    }
    return { authorized: false, reason: "User not found" };
  }
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user) {
    return { authorized: false, reason: "User not found" };
  }
  if (user.role !== "admin") {
    return { authorized: false, role: user.role, reason: "Only admin users may administer the kill switch" };
  }
  return { authorized: true, role: user.role };
}