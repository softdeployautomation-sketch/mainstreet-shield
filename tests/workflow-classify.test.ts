import { test, describe } from "node:test";
import * as assert from "node:assert";
import {
  classifyWorkflow,
  isRecurring,
  isOneTime,
  isFinishedOneTime,
  isActiveByClass,
  type WorkflowClass,
  type ClassifiableWorkflow,
} from "@/lib/workflows/classify";

function wf(triggers: Array<{ maxRuns: number }>): ClassifiableWorkflow {
  return { id: "wf_1", workflowTriggers: triggers };
}

describe("classifyWorkflow", async (t) => {
  test("unlimited trigger (maxRuns=-1) → recurring", async () => {
    const cls: WorkflowClass = classifyWorkflow(wf([{ maxRuns: -1 }]));
    assert.strictEqual(cls, "recurring");
  });

  test("maxRuns > 1 → recurring", async () => {
    const cls: WorkflowClass = classifyWorkflow(wf([{ maxRuns: 3 }]));
    assert.strictEqual(cls, "recurring");
  });

  test("maxRuns = 1 → one_time", async () => {
    const cls: WorkflowClass = classifyWorkflow(wf([{ maxRuns: 1 }]));
    assert.strictEqual(cls, "one_time");
  });

  test("no trigger → one_time", async () => {
    const cls: WorkflowClass = classifyWorkflow(wf([]));
    assert.strictEqual(cls, "one_time");
  });

  test("mixed triggers: one recurring → recurring", async () => {
    const cls: WorkflowClass = classifyWorkflow(
      wf([{ maxRuns: 1 }, { maxRuns: -1 }]),
    );
    assert.strictEqual(cls, "recurring");
  });

  test("all maxRuns=1 triggers → one_time", async () => {
    const cls: WorkflowClass = classifyWorkflow(
      wf([{ maxRuns: 1 }, { maxRuns: 1 }]),
    );
    assert.strictEqual(cls, "one_time");
  });

  test("isRecurring / isOneTime helpers", async () => {
    assert.strictEqual(isRecurring(wf([{ maxRuns: -1 }])), true);
    assert.strictEqual(isOneTime(wf([])), true);
    assert.strictEqual(isRecurring(wf([])), false);
    assert.strictEqual(isOneTime(wf([{ maxRuns: 2 }])), false);
  });

  test("isFinishedOneTime: recurring → false even if finished", async () => {
    assert.strictEqual(
      isFinishedOneTime({ ...wf([{ maxRuns: -1 }]), status: "completed" }),
      false,
    );
  });

  test("isFinishedOneTime: one_time + completed → true", async () => {
    assert.strictEqual(
      isFinishedOneTime({ ...wf([]), status: "completed" }),
      true,
    );
  });

  test("isFinishedOneTime: one_time + archived → true", async () => {
    assert.strictEqual(
      isFinishedOneTime({ ...wf([{ maxRuns: 1 }]), status: "archived" }),
      true,
    );
  });

  test("isFinishedOneTime: one_time + draft → true", async () => {
    assert.strictEqual(
      isFinishedOneTime({ ...wf([{ maxRuns: 1 }]), status: "draft" }),
      true,
    );
  });

  test("isFinishedOneTime: one_time + active → false", async () => {
    assert.strictEqual(
      isFinishedOneTime({ ...wf([{ maxRuns: 1 }]), status: "active" }),
      false,
    );
  });

  test("isActiveByClass: recurring + completed → active", async () => {
    assert.strictEqual(isActiveByClass("recurring", { status: "completed" }), true);
  });

  test("isActiveByClass: recurring + neverRun → active", async () => {
    assert.strictEqual(isActiveByClass("recurring", null), true);
  });

  test("isActiveByClass: one_time + pending → active", async () => {
    assert.strictEqual(isActiveByClass("one_time", { status: "pending" }), true);
  });

  test("isActiveByClass: one_time + completed → not active", async () => {
    assert.strictEqual(isActiveByClass("one_time", { status: "completed" }), false);
  });

  test("isActiveByClass guard: recurring without workflowTriggers still active", async () => {
    // A mapped list item (no workflowTriggers) classified as recurring must be active
    // regardless of lastRun. isActiveByClass takes cls + lastRun only — no triggers needed.
    assert.strictEqual(isActiveByClass("recurring", { status: "completed" }), true);
    assert.strictEqual(isActiveByClass("recurring", null), true);
  });

  test("page.tsx contains no 'as any'", async () => {
    // Grep-equivalent assertion: the workflows page must not use `as any` for type safety.
    const fs = await import("node:fs/promises");
    const src = await fs.readFile("app/dashboard/workflows/page.tsx", "utf-8");
    assert.strictEqual(src.includes("as any"), false);
  });
});