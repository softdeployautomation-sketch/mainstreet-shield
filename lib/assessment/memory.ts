import { db } from "@/lib/db";

export type MemoryClassification =
  | "general_knowledge"
  | "reusable_playbook"
  | "asset_specific_observation"
  | "assessment_hypothesis"
  | "verified_finding"
  | "human_approved_lesson";

export interface MemoryNodeInput {
  key: string;
  label: string;
  type: MemoryClassification;
  summary?: string;
  confidence?: number;
  source?: string;
  humanReviewed?: boolean;
}

export interface MemoryEdgeInput {
  fromKey: string;
  toKey: string;
  type: "leads_to" | "exposes" | "mitigates" | "related_to" | "evidence_for";
  confidence?: number;
  evidence?: string;
}

export async function recordAssessmentMemory(
  companyId: string,
  input: MemoryNodeInput
) {
  const { key, label, type, summary, confidence = 0.5, source } = input;

  // Upsert by key + companyId to avoid duplicate records on repeated planning
  const existing = await db.memoryNode.findFirst({
    where: { key, companyId },
  });

  if (existing) {
    // Update existing node (no duplicate creation)
    return db.memoryNode.update({
      where: { id: existing.id },
      data: {
        label,
        type,
        summary,
        confidence,
        authority: input.humanReviewed ? "human" : "agent",
        source,
        updatedAt: new Date(),
      },
    });
  }

  return db.memoryNode.create({
    data: {
      key,
      label,
      type,
      summary,
      confidence,
      authority: input.humanReviewed ? "human" : "agent",
      source,
      companyId,
    },
  });
}

export async function linkAssessmentMemory(
  companyId: string,
  input: MemoryEdgeInput
) {
  const { fromKey, toKey, type, confidence = 0.5, evidence } = input;

  // Look up the nodes by key + companyId
  const fromNode = await db.memoryNode.findFirst({
    where: { key: fromKey, companyId },
  });
  const toNode = await db.memoryNode.findFirst({
    where: { key: toKey, companyId },
  });

  if (!fromNode || !toNode) {
    throw new Error(
      `Cannot link memory: fromKey="${fromKey}" or toKey="${toKey}" not found`
    );
  }

  // Check if edge already exists to avoid duplicates
  const existing = await db.memoryEdge.findFirst({
    where: {
      fromKey: fromNode.id,
      toKey: toNode.id,
      type,
      companyId,
    },
  });

  if (existing) {
    return existing;
  }

  return db.memoryEdge.create({
    data: {
      fromKey: fromNode.id,
      toKey: toNode.id,
      type,
      confidence,
      evidence,
      companyId,
    },
  });
}

export async function getAssessmentMemory(
  companyId: string,
  options?: {
    type?: MemoryClassification;
    limit?: number;
  }
) {
  const { type, limit = 50 } = options ?? {};

  return db.memoryNode.findMany({
    where: {
      companyId,
      ...(type ? { type } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: limit,
  });
}

export async function getAssessmentMemoryEdges(companyId: string) {
  return db.memoryEdge.findMany({
    where: { companyId },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
}

export async function recordHumanApprovedLesson(
  companyId: string,
  key: string,
  label: string,
  summary: string,
  source?: string
) {
  return recordAssessmentMemory(companyId, {
    key,
    label,
    type: "human_approved_lesson",
    summary,
    confidence: 1.0,
    source,
    humanReviewed: true,
  });
}

export async function recordAssessmentHypothesis(
  companyId: string,
  key: string,
  label: string,
  summary: string,
  confidence: number,
  source?: string
) {
  return recordAssessmentMemory(companyId, {
    key,
    label,
    type: "assessment_hypothesis",
    summary,
    confidence,
    source,
    humanReviewed: false,
  });
}

export async function recordAssetObservation(
  companyId: string,
  key: string,
  label: string,
  summary: string,
  confidence: number,
  source?: string
) {
  return recordAssessmentMemory(companyId, {
    key,
    label,
    type: "asset_specific_observation",
    summary,
    confidence,
    source,
    humanReviewed: false,
  });
}