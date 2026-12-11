// Pure workflow classifier — no server-only deps, safe to import in tests.
//
// Classification (existing fields only):
//   recurring = any trigger with maxRuns === -1 || maxRuns > 1
//   one_time  = no trigger, or all triggers have maxRuns === 1
//
// Reports are group-scoped (groupId), never workflow-scoped — deleting a
// one-time Workflow must never touch ReportDocument.

export type WorkflowClass = "recurring" | "one_time";

export interface ClassifiableWorkflow {
  id: string;
  workflowTriggers: Array<{ maxRuns: number }>;
}

export function classifyWorkflow(w: ClassifiableWorkflow): WorkflowClass {
  const triggers = w.workflowTriggers;
  if (!triggers || triggers.length === 0) return "one_time";
  for (const t of triggers) {
    if (t.maxRuns === -1 || t.maxRuns > 1) return "recurring";
  }
  return "one_time";
}

export function isRecurring(w: ClassifiableWorkflow): boolean {
  return classifyWorkflow(w) === "recurring";
}

export function isOneTime(w: ClassifiableWorkflow): boolean {
  return classifyWorkflow(w) === "one_time";
}

export function isFinishedOneTime(
  w: ClassifiableWorkflow & { status: string },
): boolean {
  if (isRecurring(w)) return false;
  const finished = ["completed", "archived", "draft"];
  return finished.includes(w.status);
}

export function isActiveByClass(
  cls: WorkflowClass,
  lastRun?: { status: string } | null,
): boolean {
  return (
    cls === "recurring" ||
    lastRun?.status === "pending" ||
    lastRun?.status === "running" ||
    lastRun?.status === "needs_human"
  );
}