import { db } from "../lib/db";

async function main() {
  const fakeUsers = await db.user.findMany({
    where: { email: { endsWith: "@example.invalid" } },
    select: { id: true, email: true, role: true }
  });
  console.log(`Found ${fakeUsers.length} fake accounts`);
  const fakeUserIds = fakeUsers.map(u => u.id);

  // Delete dependent data in dependency order
  const deletes: Array<{ name: string; op: () => Promise<{ count: number }> }> = [
    { name: "WorkflowRunSteps", op: () => db.workflowRunStep.deleteMany({ where: { run: { workflow: { createdById: { in: fakeUserIds } } } } }) },
    { name: "WorkflowRuns", op: () => db.workflowRun.deleteMany({ where: { workflow: { createdById: { in: fakeUserIds } } } }) },
    { name: "WorkflowTriggers", op: () => db.workflowTrigger.deleteMany({ where: { workflow: { createdById: { in: fakeUserIds } } } }) },
    { name: "AgentFindings(step)", op: () => db.agentFinding.deleteMany({ where: { step: { workflow: { createdById: { in: fakeUserIds } } } } }) },
    { name: "WorkflowSteps", op: () => db.workflowStep.deleteMany({ where: { workflow: { createdById: { in: fakeUserIds } } } }) },
    { name: "Workflows", op: () => db.workflow.deleteMany({ where: { createdById: { in: fakeUserIds } } }) },
    { name: "AgentFindings(direct)", op: () => db.agentFinding.deleteMany({ where: { userId: { in: fakeUserIds } } }) },
    { name: "ReportDocuments", op: () => db.reportDocument.deleteMany({ where: { group: { company: { userId: { in: fakeUserIds } } } } }) },
    { name: "CompanyAssets(group)", op: () => db.companyAsset.deleteMany({ where: { group: { company: { userId: { in: fakeUserIds } } } } }) },
    { name: "CompanyAssetGroups", op: () => db.companyAssetGroup.deleteMany({ where: { company: { userId: { in: fakeUserIds } } } }) },
    { name: "CompanyAssets(direct)", op: () => db.companyAsset.deleteMany({ where: { company: { userId: { in: fakeUserIds } } } }) },
    { name: "Companies", op: () => db.company.deleteMany({ where: { userId: { in: fakeUserIds } } }) },
    { name: "MssAgentSessions", op: () => db.mssAgentSession.deleteMany({ where: { userId: { in: fakeUserIds } } }) },
    { name: "ShieldLinuxVMs", op: () => db.shieldLinuxVM.deleteMany({ where: { userId: { in: fakeUserIds } } }) },
    { name: "ClineAgentMessages", op: () => db.clineAgentMessage.deleteMany({ where: { userId: { in: fakeUserIds } } }) },
    { name: "ContextDocSteps", op: () => db.contextDocStep.deleteMany({ where: { userId: { in: fakeUserIds } } }) },
    { name: "Notifications", op: () => db.notification.deleteMany({ where: { userId: { in: fakeUserIds } } }) },
    { name: "NotificationPreferences", op: () => db.notificationPreference.deleteMany({ where: { userId: { in: fakeUserIds } } }) },
    { name: "ApprovalTokens", op: () => db.approvalToken.deleteMany({ where: { userId: { in: fakeUserIds } } }) },
    { name: "UserSettings", op: () => db.userSettings.deleteMany({ where: { userId: { in: fakeUserIds } } }) },
    { name: "VncAccess", op: () => db.vncAccess.deleteMany({ where: { vm: { userId: { in: fakeUserIds } } } }) },
    { name: "ProgramAssessments", op: () => db.programAssessment.deleteMany({ where: { program: { company: { userId: { in: fakeUserIds } } } } }) },
    { name: "Programs", op: () => db.program.deleteMany({ where: { company: { userId: { in: fakeUserIds } } } }) },
    { name: "PendingSignups", op: () => db.pendingSignup.deleteMany({ where: { email: { endsWith: "@example.invalid" } } }) },
    { name: "ReferralLinks", op: () => db.referralLink.deleteMany({ where: { userId: { in: fakeUserIds } } }) },
    { name: "Referrals(referrer)", op: () => db.referral.deleteMany({ where: { referrerId: { in: fakeUserIds } } }) },
    { name: "Referrals(referred)", op: () => db.referral.deleteMany({ where: { referredId: { in: fakeUserIds } } }) },
    { name: "SignupInvites", op: () => db.signupInvite.deleteMany({ where: { createdBy: { in: fakeUserIds } } }) },
    { name: "Users", op: () => db.user.deleteMany({ where: { id: { in: fakeUserIds } } }) },
  ];

  for (const d of deletes) {
    const result = await d.op();
    console.log(`  ${d.name}: ${result.count}`);
  }

  const remaining = await db.user.count({ where: { email: { endsWith: "@example.invalid" } } });
  console.log(`\nRemaining @example.invalid users: ${remaining}`);

  const allUsers = await db.user.count();
  console.log(`Total users remaining: ${allUsers}`);

  const legit = await db.user.findMany({
    where: { email: { not: { endsWith: "@example.invalid" } } },
    select: { email: true, role: true, tier: true }
  });
  console.log("\nLegitimate users:");
  for (const u of legit) console.log(`  ${u.email} | ${u.role} | Tier ${u.tier}`);
}

main().catch(async (e) => { console.error("FATAL:", e); process.exit(1); });
