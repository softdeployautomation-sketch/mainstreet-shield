import { db } from "../lib/db";

async function main() {
  // Count all users
  const totalUsers = await db.user.count();
  console.log(`Total users in DB: ${totalUsers}`);

  // Find all example.invalid accounts
  const fakeAccounts = await db.user.findMany({
    where: {
      email: { endsWith: "@example.invalid" }
    },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      tier: true,
      referredBy: true,
      referredByLinkId: true,
      createdAt: true,
    },
    orderBy: { createdAt: "asc" }
  });

  console.log(`\nFake accounts (@example.invalid): ${fakeAccounts.length}`);
  console.log("\n--- All fake accounts ---");
  for (const u of fakeAccounts) {
    console.log(`${u.createdAt.toISOString().slice(0, 19)} | ${(u.role ?? "").padEnd(6)} | ${(u.tier ?? "").padEnd(6)} | ref=${u.referredBy ?? "—"} | ${u.email}`);
  }

  // Count by role
  const adminCount = fakeAccounts.filter(u => u.role === "admin").length;
  const userCount = fakeAccounts.filter(u => u.role === "user").length;
  console.log(`\nBreakdown: ${adminCount} admin, ${userCount} user`);

  // Check for non-example.invalid accounts (legitimate)
  const legitAccounts = await db.user.findMany({
    where: {
      email: { not: { endsWith: "@example.invalid" } }
    },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      tier: true,
      referredBy: true,
      createdAt: true,
    },
    orderBy: { createdAt: "asc" }
  });

  console.log(`\nLegitimate accounts (non-example.invalid): ${legitAccounts.length}`);
  for (const u of legitAccounts) {
    console.log(`${u.createdAt.toISOString().slice(0, 19)} | ${(u.role ?? "").padEnd(6)} | ${(u.tier ?? "").padEnd(6)} | ref=${u.referredBy ?? "—"} | ${u.email}`);
  }

  // Check PendingSignups for example.invalid
  const fakePending = await db.pendingSignup.count({
    where: { email: { endsWith: "@example.invalid" } }
  });
  console.log(`\nPendingSignups @example.invalid: ${fakePending}`);

  // Check ReferralLinks for example.invalid users
  const fakeLinks = await db.referralLink.count({
    where: { user: { email: { endsWith: "@example.invalid" } } }
  });
  console.log(`ReferralLinks for fake users: ${fakeLinks}`);

  // Check Referrals created by fake users
  const fakeReferrals = await db.referral.count({
    where: { referrer: { email: { endsWith: "@example.invalid" } } }
  });
  console.log(`Referral rows where referrer is fake: ${fakeReferrals}`);
}

main().catch(console.error);
