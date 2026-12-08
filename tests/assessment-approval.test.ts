import { describe, it, before, after } from "node:test";
import assert from "node:assert";
import { PrismaClient } from "@prisma/client";

import {
  requestPlanApproval,
  decidePlanApproval,
  verifyPlanApproval,
  invalidatePlanApproval,
  computeScopeFingerprint,
  assertPlanExecutionAllowed,
  getPendingApprovals,
  getEligibleApprovers,
} from "../lib/assessment/approval";
import { updatePlanStatus, markPlanExecuted } from "../lib/assessment/planner";

const db = new PrismaClient();

const created: {
  users: string[];
  companies: string[];
  groups: string[];
  assets: string[];
  workflows: string[];
  notifications: string[];
} = {
  users: [],
  companies: [],
  groups: [],
  assets: [],
  workflows: [],
  notifications: [],
};

async function makeUser(role: "user" | "admin" = "user", email?: string) {
  const unique = `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  const user = await db.user.create({
    data: {
      email: email ? email.replace(/@/, `${unique}@`) : `user_${unique}@example.invalid`,
      role,
      tier: "1",
    },
  });
  created.users.push(user.id);
  return user;
}

async function makeCompany(userId: string, name?: string) {
  const company = await db.company.create({
    data: { userId, name: name ?? `Test Co ${Date.now()}` },
  });
  created.companies.push(company.id);
  return company;
}

async function makeGroup(companyId: string, name?: string) {
  const group = await db.companyAssetGroup.create({
    data: { companyId, name: name ?? `Group ${Date.now()}` },
  });
  created.groups.push(group.id);
  return group;
}

async function makeAsset(companyId: string, groupId: string, inScope = true) {
  const asset = await db.companyAsset.create({
    data: {
      companyId,
      groupId,
      name: `asset-${Date.now()}`,
      type: "web",
      target: `target-${Date.now()}.example.invalid`,
      inScope,
    },
  });
  created.assets.push(asset.id);
  return asset;
}

function planData(groupId: string, overrides: Record<string, unknown> = {}) {
  return {
    planId: "placeholder",
    assetGroupId: groupId,
    assetGroupName: "Test Group",
    scope: {
      included: ["target-1.example.invalid"],
      excluded: ["target-2.example.invalid"],
      restrictions: [],
    },
    assessmentObjective: "synthetic test objective",
    selectedPlaybooks: [
      { playbookId: "pb-1", name: "PB1", category: "web", reason: "r" },
    ],
    proposedStages: [],
    relevantModules: ["nmap", "nuclei"],
    prerequisites: [],
    missingPrerequisites: [],
    expectedEvidence: [],
    riskAndImpact: [],
    requiredApprovals: [],
    estimatedResourceRequirements: {
      estimatedHours: 1,
      modulesRequired: ["nmap"],
      humanReviewNeeded: true,
    },
    completionCriteria: [],
    createdAt: new Date().toISOString(),
    status: "proposed",
    ...overrides,
  } as Record<string, unknown>;
}

async function createPlanWorkflow(
  companyId: string,
  createdById: string,
  groupId: string,
  status: "proposed" | "approved" | "rejected" | "executed" = "proposed",
  overrides: Record<string, unknown> = {}
) {
  const workflow = await db.workflow.create({
    data: {
      companyId,
      createdById,
      name: `assessment_plan_${groupId}_${Date.now()}`,
      description: "synthetic assessment plan",
      agentPrompt: JSON.stringify(planData(groupId, overrides)),
      status,
    },
  });
  created.workflows.push(workflow.id);
  return workflow;
}

async function tokenValueFor(approvalTokenId: string): Promise<string> {
  const token = await db.approvalToken.findUnique({
    where: { id: approvalTokenId },
    select: { token: true },
  });
  if (!token) throw new Error("Approval token not found");
  return token.token;
}

async function countNotificationsFor(userId: string): Promise<number> {
  return db.notification.count({ where: { userId } });
}

async function cleanup() {
  for (const id of created.workflows) {
    await db.workflowRun.deleteMany({ where: { workflowId: id } });
    await db.workflowTrigger.deleteMany({ where: { workflowId: id } });
    await db.workflowStep.deleteMany({ where: { workflowId: id } });
    await db.workflow.delete({ where: { id } });
  }
  for (const id of created.notifications) {
    await db.notification.delete({ where: { id } });
  }
  for (const id of created.assets) {
    await db.companyAsset.delete({ where: { id } });
  }
  for (const id of created.groups) {
    await db.companyAssetGroup.delete({ where: { id } });
  }
  for (const id of created.companies) {
    await db.company.delete({ where: { id } });
  }
  for (const id of created.users) {
    await db.notification.deleteMany({ where: { userId: id } });
    await db.approvalToken.deleteMany({ where: { userId: id } });
    await db.user.delete({ where: { id } });
  }
}

describe("Phase 4C + 4D — assessment plan human approval enforcement", () => {
  before(async () => {
    await cleanup();
  });

  after(async () => {
    await cleanup();
    await db.$disconnect();
  });

  describe("scope fingerprint", () => {
    it("computeScopeFingerprint is deterministic and changes when scope/playbooks/modules change", () => {
      const a = computeScopeFingerprint({
        assetGroupId: "g1",
        scopeIncluded: ["a"],
        scopeExcluded: ["b"],
        selectedPlaybookIds: ["pb-1"],
        relevantModules: ["nmap"],
        assessmentObjective: "obj",
      });
      const b = computeScopeFingerprint({
        assetGroupId: "g1",
        scopeIncluded: ["a"],
        scopeExcluded: ["b"],
        selectedPlaybookIds: ["pb-1"],
        relevantModules: ["nmap"],
        assessmentObjective: "obj",
      });
      const c = computeScopeFingerprint({
        assetGroupId: "g1",
        scopeIncluded: ["a"],
        scopeExcluded: ["b"],
        selectedPlaybookIds: ["pb-1"],
        relevantModules: ["nmap", "nuclei"],
        assessmentObjective: "obj",
      });
      assert.equal(a, b);
      assert.notEqual(a, c);
    });
  });

  describe("approval request delivery", () => {
    it("notification is created for the intended reviewer (admin), not the requester", async () => {
      const requester = await makeUser("user");
      const company = await makeCompany(requester.id);
      const admin = await makeUser("admin");
      await makeCompany(admin.id, "Admin Co");
      const group = await makeGroup(company.id);

      const notifsBefore = await countNotificationsFor(admin.id);

      const plan = await createPlanWorkflow(company.id, requester.id, group.id, "proposed");
      const fp = computeScopeFingerprint({
        assetGroupId: group.id,
        scopeIncluded: ["a"],
        scopeExcluded: ["b"],
        selectedPlaybookIds: ["pb-1"],
        relevantModules: ["nmap"],
        assessmentObjective: "obj",
      });
      await requestPlanApproval({
        planId: plan.id,
        companyId: company.id,
        workflowId: plan.id,
        assetGroupId: group.id,
        scopeFingerprint: fp,
        requestingUserId: requester.id,
      });

      const notifsAfter = await countNotificationsFor(admin.id);
      assert.equal(notifsAfter, notifsBefore + 1, "admin should receive a new notification");
    });

    it("duplicate requests do not create duplicate notifications (idempotent)", async () => {
      const requester = await makeUser("user");
      const company = await makeCompany(requester.id);
      const admin = await makeUser("admin");
      await makeCompany(admin.id, "Admin Co");
      const group = await makeGroup(company.id);

      const plan = await createPlanWorkflow(company.id, requester.id, group.id, "proposed");
      const fp = computeScopeFingerprint({
        assetGroupId: group.id,
        scopeIncluded: ["a"],
        scopeExcluded: ["b"],
        selectedPlaybookIds: ["pb-1"],
        relevantModules: ["nmap"],
        assessmentObjective: "obj",
      });

      await requestPlanApproval({
        planId: plan.id,
        companyId: company.id,
        workflowId: plan.id,
        assetGroupId: group.id,
        scopeFingerprint: fp,
        requestingUserId: requester.id,
      });

      const notifsAfterFirst = await countNotificationsFor(admin.id);

      await requestPlanApproval({
        planId: plan.id,
        companyId: company.id,
        workflowId: plan.id,
        assetGroupId: group.id,
        scopeFingerprint: fp,
        requestingUserId: requester.id,
      });

      const notifsAfterSecond = await countNotificationsFor(admin.id);
      assert.equal(notifsAfterSecond, notifsAfterFirst, "no duplicate notification should be created");
    });

    it("approval tokens are not exposed in getPendingApprovals responses", async () => {
      const requester = await makeUser("user");
      const company = await makeCompany(requester.id);
      const admin = await makeUser("admin");
      await makeCompany(admin.id, "Admin Co");
      const group = await makeGroup(company.id);

      const plan = await createPlanWorkflow(company.id, requester.id, group.id, "proposed");
      const fp = computeScopeFingerprint({
        assetGroupId: group.id,
        scopeIncluded: ["a"],
        scopeExcluded: ["b"],
        selectedPlaybookIds: ["pb-1"],
        relevantModules: ["nmap"],
        assessmentObjective: "obj",
      });
      const req = await requestPlanApproval({
        planId: plan.id,
        companyId: company.id,
        workflowId: plan.id,
        assetGroupId: group.id,
        scopeFingerprint: fp,
        requestingUserId: requester.id,
      });

      const pending = await getPendingApprovals(company.id);
      const entry = pending.find((p) => p && p.approvalTokenId === req.approvalTokenId)!;
      assert.ok(entry, "approval entry should be listed");
      assert.equal((entry as any).token, undefined, "raw token must not be exposed in pending approvals response");
    });
  });

  describe("role-based approval authorization", () => {
    it("authorized admin reviewers can approve", async () => {
      const requester = await makeUser("user");
      const company = await makeCompany(requester.id);
      const admin = await makeUser("admin");
      await makeCompany(admin.id, "Admin Co");
      const group = await makeGroup(company.id);
      const plan = await createPlanWorkflow(company.id, requester.id, group.id, "proposed");

      const req = await requestPlanApproval({
        planId: plan.id,
        companyId: company.id,
        workflowId: plan.id,
        assetGroupId: group.id,
        scopeFingerprint: computeScopeFingerprint({
          assetGroupId: group.id,
          scopeIncluded: ["a"],
          scopeExcluded: ["b"],
          selectedPlaybookIds: ["pb-1"],
          relevantModules: ["nmap"],
          assessmentObjective: "obj",
        }),
        requestingUserId: requester.id,
      });
      const token = await tokenValueFor(req.approvalTokenId);
      const result = await decidePlanApproval(token, "approve", admin.id);
      assert.equal(result.decision, "approve");
      assert.equal(result.decidedBy, admin.id);

      const verified = await verifyPlanApproval(plan.id, company.id);
      assert.equal(verified.approved, true);
      assert.equal(verified.approvedBy, admin.id);
    });

    it("unauthorized (non-admin) reviewers cannot approve", async () => {
      const requester = await makeUser("user");
      const company = await makeCompany(requester.id);
      const nonAdmin = await makeUser("user");
      await makeCompany(nonAdmin.id, "NonAdmin Co");
      const group = await makeGroup(company.id);
      const plan = await createPlanWorkflow(company.id, requester.id, group.id, "proposed");

      const req = await requestPlanApproval({
        planId: plan.id,
        companyId: company.id,
        workflowId: plan.id,
        assetGroupId: group.id,
        scopeFingerprint: computeScopeFingerprint({
          assetGroupId: group.id,
          scopeIncluded: ["a"],
          scopeExcluded: ["b"],
          selectedPlaybookIds: ["pb-1"],
          relevantModules: ["nmap"],
          assessmentObjective: "obj",
        }),
        requestingUserId: requester.id,
      });
      const token = await tokenValueFor(req.approvalTokenId);
      await assert.rejects(decidePlanApproval(token, "approve", nonAdmin.id), /Insufficient permissions/);
    });

    it("plan creators cannot approve their own plans (self-approval)", async () => {
      const requester = await makeUser("admin");
      const company = await makeCompany(requester.id);
      const group = await makeGroup(company.id);
      const plan = await createPlanWorkflow(company.id, requester.id, group.id, "proposed");

      const req = await requestPlanApproval({
        planId: plan.id,
        companyId: company.id,
        workflowId: plan.id,
        assetGroupId: group.id,
        scopeFingerprint: computeScopeFingerprint({
          assetGroupId: group.id,
          scopeIncluded: ["a"],
          scopeExcluded: ["b"],
          selectedPlaybookIds: ["pb-1"],
          relevantModules: ["nmap"],
          assessmentObjective: "obj",
        }),
        requestingUserId: requester.id,
      });
      const token = await tokenValueFor(req.approvalTokenId);
      await assert.rejects(decidePlanApproval(token, "approve", requester.id), /Self-approval/);
    });
  });

  describe("execution boundary enforcement", () => {
    it("pending (proposed) plans cannot execute", async () => {
      const requester = await makeUser("user");
      const company = await makeCompany(requester.id);
      const group = await makeGroup(company.id);
      const plan = await createPlanWorkflow(company.id, requester.id, group.id, "proposed");

      await assert.rejects(assertPlanExecutionAllowed(plan.id, company.id));
    });

    it("an approved plan passes the approval check and can be marked executed", async () => {
      const requester = await makeUser("user");
      const company = await makeCompany(requester.id);
      const admin = await makeUser("admin");
      await makeCompany(admin.id, "Admin Co");
      const group = await makeGroup(company.id);
      const plan = await createPlanWorkflow(company.id, requester.id, group.id, "proposed");

      const req = await requestPlanApproval({
        planId: plan.id,
        companyId: company.id,
        workflowId: plan.id,
        assetGroupId: group.id,
        scopeFingerprint: computeScopeFingerprint({
          assetGroupId: group.id,
          scopeIncluded: ["a"],
          scopeExcluded: ["b"],
          selectedPlaybookIds: ["pb-1"],
          relevantModules: ["nmap"],
          assessmentObjective: "obj",
        }),
        requestingUserId: requester.id,
      });
      const token = await tokenValueFor(req.approvalTokenId);
      await decidePlanApproval(token, "approve", admin.id);

      const verified = await verifyPlanApproval(plan.id, company.id);
      assert.equal(verified.approved, true);
      await markPlanExecuted(plan.id, company.id);
    });

    it("rejected plans cannot execute", async () => {
      const requester = await makeUser("user");
      const company = await makeCompany(requester.id);
      const admin = await makeUser("admin");
      await makeCompany(admin.id, "Admin Co");
      const group = await makeGroup(company.id);
      const plan = await createPlanWorkflow(company.id, requester.id, group.id, "proposed");

      const req = await requestPlanApproval({
        planId: plan.id,
        companyId: company.id,
        workflowId: plan.id,
        assetGroupId: group.id,
        scopeFingerprint: computeScopeFingerprint({
          assetGroupId: group.id,
          scopeIncluded: ["a"],
          scopeExcluded: ["b"],
          selectedPlaybookIds: ["pb-1"],
          relevantModules: ["nmap"],
          assessmentObjective: "obj",
        }),
        requestingUserId: requester.id,
      });
      const token = await tokenValueFor(req.approvalTokenId);
      await decidePlanApproval(token, "reject", admin.id);

      const verified = await verifyPlanApproval(plan.id, company.id);
      assert.equal(verified.approved, false);
      await assert.rejects(markPlanExecuted(plan.id, company.id));
    });

    it("modified plans require renewed approval (fingerprint mismatch)", async () => {
      const requester = await makeUser("user");
      const company = await makeCompany(requester.id);
      const admin = await makeUser("admin");
      await makeCompany(admin.id, "Admin Co");
      const group = await makeGroup(company.id);
      const plan = await createPlanWorkflow(company.id, requester.id, group.id, "proposed");

      const fp1 = computeScopeFingerprint({
        assetGroupId: group.id,
        scopeIncluded: ["a"],
        scopeExcluded: ["b"],
        selectedPlaybookIds: ["pb-1"],
        relevantModules: ["nmap"],
        assessmentObjective: "obj A",
      });
      const req = await requestPlanApproval({
        planId: plan.id,
        companyId: company.id,
        workflowId: plan.id,
        assetGroupId: group.id,
        scopeFingerprint: fp1,
        requestingUserId: requester.id,
      });
      const token = await tokenValueFor(req.approvalTokenId);
      await decidePlanApproval(token, "approve", admin.id);

      const wf = await db.workflow.findUnique({ where: { id: plan.id } });
      const planData = wf?.agentPrompt ? JSON.parse(wf.agentPrompt) : null;
      if (!planData) throw new Error("plan data missing");
      planData.assessmentObjective = "obj B (changed)";
      await db.workflow.update({
        where: { id: plan.id },
        data: { agentPrompt: JSON.stringify(planData) },
      });

      const verified = await verifyPlanApproval(plan.id, company.id);
      assert.equal(verified.approved, false);
      assert.match(verified.reason!, /scope has changed/);
    });

    it("reopening a plan to proposed invalidates its prior approval", async () => {
      const requester = await makeUser("user");
      const company = await makeCompany(requester.id);
      const admin = await makeUser("admin");
      await makeCompany(admin.id, "Admin Co");
      const group = await makeGroup(company.id);
      const plan = await createPlanWorkflow(company.id, requester.id, group.id, "proposed");

      const req = await requestPlanApproval({
        planId: plan.id,
        companyId: company.id,
        workflowId: plan.id,
        assetGroupId: group.id,
        scopeFingerprint: computeScopeFingerprint({
          assetGroupId: group.id,
          scopeIncluded: ["a"],
          scopeExcluded: ["b"],
          selectedPlaybookIds: ["pb-1"],
          relevantModules: ["nmap"],
          assessmentObjective: "obj",
        }),
        requestingUserId: requester.id,
      });
      const token = await tokenValueFor(req.approvalTokenId);
      await decidePlanApproval(token, "approve", admin.id);

      await updatePlanStatus(company.id, plan.id, "proposed");

      const verified = await verifyPlanApproval(plan.id, company.id);
      assert.equal(verified.approved, false);
    });

    it("expired approvals are rejected", async () => {
      const requester = await makeUser("user");
      const company = await makeCompany(requester.id);
      const admin = await makeUser("admin");
      await makeCompany(admin.id, "Admin Co");
      const group = await makeGroup(company.id);
      const plan = await createPlanWorkflow(company.id, requester.id, group.id, "proposed");

      const req = await requestPlanApproval({
        planId: plan.id,
        companyId: company.id,
        workflowId: plan.id,
        assetGroupId: group.id,
        scopeFingerprint: computeScopeFingerprint({
          assetGroupId: group.id,
          scopeIncluded: ["a"],
          scopeExcluded: ["b"],
          selectedPlaybookIds: ["pb-1"],
          relevantModules: ["nmap"],
          assessmentObjective: "obj",
        }),
        requestingUserId: requester.id,
      });
      const token = await tokenValueFor(req.approvalTokenId);
      await decidePlanApproval(token, "approve", admin.id);

      await db.approvalToken.update({
        where: { id: req.approvalTokenId },
        data: { expiresAt: new Date(Date.now() - 1000 * 60 * 60 * 24) },
      });

      const verified = await verifyPlanApproval(plan.id, company.id);
      assert.equal(verified.approved, false);
      assert.match(verified.reason!, /expired/);
    });

    it("revoked approvals are rejected", async () => {
      const requester = await makeUser("user");
      const company = await makeCompany(requester.id);
      const admin = await makeUser("admin");
      await makeCompany(admin.id, "Admin Co");
      const group = await makeGroup(company.id);
      const plan = await createPlanWorkflow(company.id, requester.id, group.id, "proposed");

      const req = await requestPlanApproval({
        planId: plan.id,
        companyId: company.id,
        workflowId: plan.id,
        assetGroupId: group.id,
        scopeFingerprint: computeScopeFingerprint({
          assetGroupId: group.id,
          scopeIncluded: ["a"],
          scopeExcluded: ["b"],
          selectedPlaybookIds: ["pb-1"],
          relevantModules: ["nmap"],
          assessmentObjective: "obj",
        }),
        requestingUserId: requester.id,
      });
      const token = await tokenValueFor(req.approvalTokenId);
      await decidePlanApproval(token, "approve", admin.id);

      await invalidatePlanApproval(plan.id, company.id);

      const verified = await verifyPlanApproval(plan.id, company.id);
      assert.equal(verified.approved, false);
    });

    it("approval for one asset group does not authorize another", async () => {
      const requester = await makeUser("user");
      const company = await makeCompany(requester.id);
      const admin = await makeUser("admin");
      await makeCompany(admin.id, "Admin Co");
      const groupA = await makeGroup(company.id, "Group A");
      const groupB = await makeGroup(company.id, "Group B");

      const planA = await createPlanWorkflow(company.id, requester.id, groupA.id, "proposed");
      const planB = await createPlanWorkflow(company.id, requester.id, groupB.id, "proposed");

      const reqA = await requestPlanApproval({
        planId: planA.id,
        companyId: company.id,
        workflowId: planA.id,
        assetGroupId: groupA.id,
        scopeFingerprint: computeScopeFingerprint({
          assetGroupId: groupA.id,
          scopeIncluded: ["a"],
          scopeExcluded: ["b"],
          selectedPlaybookIds: ["pb-1"],
          relevantModules: ["nmap"],
          assessmentObjective: "obj A",
        }),
        requestingUserId: requester.id,
      });
      const tokenA = await tokenValueFor(reqA.approvalTokenId);
      await decidePlanApproval(tokenA, "approve", admin.id);

      assert.equal((await verifyPlanApproval(planA.id, company.id)).approved, true);
      assert.equal((await verifyPlanApproval(planB.id, company.id)).approved, false);
      await assert.rejects(markPlanExecuted(planB.id, company.id));
    });

    it("direct approved/rejected/executed status transitions are blocked (no status-field bypass)", async () => {
      const requester = await makeUser("user");
      const company = await makeCompany(requester.id);
      const group = await makeGroup(company.id);
      const plan = await createPlanWorkflow(company.id, requester.id, group.id, "proposed");

      await assert.rejects(updatePlanStatus(company.id, plan.id, "approved"), /not allowed/);
      await assert.rejects(updatePlanStatus(company.id, plan.id, "rejected"), /not allowed/);
      await assert.rejects(updatePlanStatus(company.id, plan.id, "executed"), /execution layer/);

      const wf = await db.workflow.findUnique({ where: { id: plan.id } });
      assert.equal(wf?.status, "proposed");
    });
  });

  describe("eligible approvers", () => {
    it("getEligibleApprovers returns admin users", async () => {
      const requester = await makeUser("user");
      const company = await makeCompany(requester.id);
      const admin = await makeUser("admin");
      await makeCompany(admin.id, "Admin Co");

      const approvers = await getEligibleApprovers(company.id);
      assert.ok(approvers.some((a) => a.id === admin.id && a.role === "admin"), "admin should be an eligible approver");
      assert.ok(!approvers.some((a) => a.id === requester.id && a.role === "user"), "non-admin requester should not be an eligible approver");
    });
  });
});
