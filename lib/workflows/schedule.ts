import "server-only";

import { db } from "@/lib/db";
import { nextRunAt, parseCron, parseTimeToHHMM } from "./cron";

export type ScheduleTriggerType = "daily" | "one_time" | "custom" | "manual";

export interface WorkflowScheduleInput {
  triggerType?: ScheduleTriggerType;
  dailyTime?: string;
  oneTimeDateTime?: string;
  cron?: string;
  enabled?: boolean;
}

export interface WorkflowTriggerSummary {
  id: string;
  cron: string;
  enabled: boolean;
  nextRunAt: Date | null;
  lastRunAt: Date | null;
  runsDone: number;
  maxRuns: number;
}

/**
 * Create, replace, toggle or remove a workflow's schedule.
 *
 * Cron times are interpreted in the server's local timezone (the scheduler
 * runs in-process), which is Europe/Berlin on the production VPS. This keeps
 * behaviour identical to the existing scheduler/nextRunAt logic.
 */
export async function applyWorkflowSchedule(
  workflowId: string,
  input: WorkflowScheduleInput,
  now: Date = new Date(),
): Promise<{ ok: true; triggers: WorkflowTriggerSummary[] } | { error: string }> {
  const existing = await db.workflowTrigger.findMany({
    where: { workflowId },
    orderBy: { id: "asc" },
  });

  const type = input.triggerType;

  // Toggle-only update (no schedule type supplied).
  if (!type) {
    if (input.enabled === undefined) return { error: "nothing_to_update" };
    if (existing.length === 0) return { error: "no_trigger" };
    await db.workflowTrigger.updateMany({
      where: { workflowId },
      data: { enabled: input.enabled },
    });
    if (input.enabled) {
      await db.workflow.update({ where: { id: workflowId }, data: { status: "active" } });
    }
    const triggers = await db.workflowTrigger.findMany({
      where: { workflowId },
      orderBy: { id: "asc" },
    });
    return { ok: true, triggers };
  }

  if (type === "manual") {
    await db.workflowTrigger.deleteMany({ where: { workflowId } });
    return { ok: true, triggers: [] };
  }

  let cron: string;
  let maxRuns = -1;
  let next: Date | null = null;
  let resetRuns = false;

  if (type === "daily") {
    const parsed = parseTimeToHHMM(input.dailyTime ?? "");
    if (!parsed) return { error: "invalid_daily_time" };
    cron = `${parsed.minutes} ${parsed.hours} * * *`;
    next = nextRunAt(cron, now);
  } else if (type === "one_time") {
    if (!input.oneTimeDateTime) return { error: "one_time_date_required" };
    const dt = new Date(input.oneTimeDateTime);
    if (Number.isNaN(dt.getTime())) return { error: "invalid_one_time_date" };
    if (dt <= now) return { error: "one_time_date_not_future" };
    cron = `${dt.getMinutes()} ${dt.getHours()} ${dt.getDate()} ${dt.getMonth() + 1} *`;
    maxRuns = 1;
    next = dt;
    resetRuns = true;
  } else {
    if (!input.cron) return { error: "cron_required" };
    if (!parseCron(input.cron)) return { error: "invalid_cron" };
    cron = input.cron.trim();
    next = nextRunAt(cron, now);
    if (!next) return { error: "cron_no_future_run" };
  }

  if (!next) return { error: "cron_no_future_run" };

  const enabled = input.enabled ?? true;
  const data = {
    cron,
    enabled,
    maxRuns,
    nextRunAt: next,
    ...(resetRuns ? { runsDone: 0, lastRunAt: null } : {}),
  };

  await db.$transaction(async (tx) => {
    const first = existing[0];
    if (first) {
      await tx.workflowTrigger.update({ where: { id: first.id }, data });
      if (existing.length > 1) {
        await tx.workflowTrigger.deleteMany({
          where: { id: { in: existing.slice(1).map((t) => t.id) } },
        });
      }
    } else {
      await tx.workflowTrigger.create({ data: { workflowId, ...data } });
    }
    if (enabled) {
      await tx.workflow.update({ where: { id: workflowId }, data: { status: "active" } });
    }
  });

  const triggers = await db.workflowTrigger.findMany({
    where: { workflowId },
    orderBy: { id: "asc" },
  });
  return { ok: true, triggers };
}
