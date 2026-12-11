import { describe, it, before, after } from "node:test";
import assert from "node:assert";
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

const createdUsers: string[] = [];

async function makeUser(email?: string) {
  const unique = `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  const user = await db.user.create({
    data: {
      email: email ? email.replace(/@/, `${unique}@`) : `autonomy_${unique}@example.invalid`,
      role: "user",
      tier: "3",
    },
  });
  createdUsers.push(user.id);
  return user;
}

async function cleanup() {
  for (const id of createdUsers) {
    await db.userSettings.deleteMany({ where: { userId: id } });
    await db.user.delete({ where: { id } });
  }
}

describe("MSS Agent autonomy settings mapping (persistence layer)", () => {
  before(async () => {
    await cleanup();
  });

  after(async () => {
    await cleanup();
    await db.$disconnect();
  });

  it("defaults to false when no UserSettings row exists", async () => {
    const user = await makeUser();
    const row = await db.userSettings.findUnique({ where: { userId: user.id } });
    assert.equal(row, null, "no settings row should exist yet");
    // Absence of a row is treated as disabled (OFF) by the API/page.
    assert.equal(Boolean(row?.autonomousEnabled), false, "default autonomy is OFF");
  });

  it("defaults to false on a freshly created UserSettings row", async () => {
    const user = await makeUser();
    const row = await db.userSettings.create({
      data: { userId: user.id },
      select: { autonomousEnabled: true },
    });
    assert.equal(row.autonomousEnabled, false, "DB default for autonomousEnabled is false");
  });

  it("persists autonomousEnabled round-trip (true then false)", async () => {
    const user = await makeUser();

    const created = await db.userSettings.create({
      data: { userId: user.id },
      select: { autonomousEnabled: true },
    });
    assert.equal(created.autonomousEnabled, false, "starts false");

    const updated = await db.userSettings.update({
      where: { userId: user.id },
      data: { autonomousEnabled: true },
      select: { autonomousEnabled: true },
    });
    assert.equal(updated.autonomousEnabled, true, "saved true reads back true");

    const flipped = await db.userSettings.update({
      where: { userId: user.id },
      data: { autonomousEnabled: false },
      select: { autonomousEnabled: true },
    });
    assert.equal(flipped.autonomousEnabled, false, "saved false reads back false");
  });

  it("updating other settings fields leaves autonomousEnabled untouched", async () => {
    const user = await makeUser();

    await db.userSettings.create({
      data: { userId: user.id, autonomousEnabled: true },
    });

    await db.userSettings.update({
      where: { userId: user.id },
      data: { clineModelId: "claude-3-5-sonnet" },
    });

    const row = await db.userSettings.findUnique({
      where: { userId: user.id },
      select: { autonomousEnabled: true, clineModelId: true },
    });
    assert.ok(row);
    assert.equal(row!.autonomousEnabled, true, "autonomousEnabled preserved when not provided");
    assert.equal(row!.clineModelId, "claude-3-5-sonnet");
  });

  it("UserSettings row is owner-scoped to its userId", async () => {
    const a = await makeUser("a@example.com");
    const b = await makeUser("b@example.com");

    await db.userSettings.create({ data: { userId: a.id, autonomousEnabled: true } });
    await db.userSettings.create({ data: { userId: b.id, autonomousEnabled: false } });

    const ra = await db.userSettings.findUnique({ where: { userId: a.id }, select: { autonomousEnabled: true } });
    const rb = await db.userSettings.findUnique({ where: { userId: b.id }, select: { autonomousEnabled: true } });
    assert.ok(ra && rb);
    assert.equal(ra!.autonomousEnabled, true, "user A sees own setting");
    assert.equal(rb!.autonomousEnabled, false, "user B sees own setting");
    assert.notEqual(ra!.autonomousEnabled, rb!.autonomousEnabled, "settings are not shared between users");
  });
});
