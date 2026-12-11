"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { describeCron, formatTime12, parseCron, parseTimeToHHMM } from "@/lib/workflows/cron";

interface WorkflowStep {
  id?: string;
  name: string;
  tool?: string | null;
  target?: string | null;
  order?: number;
  status?: string;
}

interface WorkflowTrigger {
  id: string;
  cron: string;
  enabled: boolean;
  nextRunAt: string | null;
  lastRunAt: string | null;
  maxRuns: number;
  runsDone: number;
}

interface WorkflowRun {
  id: string;
  status: string;
  startedAt: string | null;
  endedAt: string | null;
  sessionId: string | null;
}

interface Workflow {
  id: string;
  name: string;
  description: string | null;
  agentPrompt: string | null;
  status: string;
  createdAt: string;
  updatedAt: string;
  steps: WorkflowStep[];
  workflowTriggers: WorkflowTrigger[];
  workflowRuns: WorkflowRun[];
}

function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function toLocalDateTimeInput(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}T${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

function runDotClass(status: string): string {
  if (status === "completed") return "bg-severity-low";
  if (status === "failed") return "bg-severity-critical";
  if (status === "needs_human") return "bg-severity-medium";
  return "bg-fg-muted";
}

export default function WorkflowDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [workflow, setWorkflow] = useState<Workflow | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editAgentPrompt, setEditAgentPrompt] = useState("");
  const [editStatus, setEditStatus] = useState<"draft" | "active" | "completed" | "archived">("draft");
  const [editSteps, setEditSteps] = useState<WorkflowStep[]>([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  // Schedule editor state (12-hour picker; converted to 24h on save).
  const [scheduleEditing, setScheduleEditing] = useState(false);
  const [scheduleType, setScheduleType] = useState<"daily" | "one_time" | "custom" | "manual">("manual");
  const [schedHour, setSchedHour] = useState(12);
  const [schedMinute, setSchedMinute] = useState(0);
  const [schedMeridiem, setSchedMeridiem] = useState<"AM" | "PM">("PM");
  const [schedDateTime, setSchedDateTime] = useState("");
  const [schedCron, setSchedCron] = useState("10 12 * * *");
  const [schedEnabled, setSchedEnabled] = useState(true);
  const [scheduleSaving, setScheduleSaving] = useState(false);
  const [scheduleError, setScheduleError] = useState("");

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const res = await fetch(`/api/workflows/${encodeURIComponent(id)}`, {
          credentials: "same-origin",
        });
        if (!res.ok) {
          if (res.status === 404 || res.status === 403) {
            if (!cancelled) {
              setError("Workflow not found or you don't have access to it.");
              setLoading(false);
            }
            return;
          }
          throw new Error("Failed to load workflow");
        }
        const data = await res.json();
        if (cancelled) return;
        setWorkflow(data.workflow);
        setEditName(data.workflow.name);
        setEditDescription(data.workflow.description ?? "");
        setEditAgentPrompt(data.workflow.agentPrompt ?? "");
        setEditStatus(data.workflow.status as "draft" | "active" | "completed" | "archived");
        setEditSteps(data.workflow.steps);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load workflow");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    load();

    return () => {
      cancelled = true;
    };
  }, [id]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`/api/workflows/${encodeURIComponent(id)}`, {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editName.trim(),
          description: editDescription.trim() || undefined,
          agent_prompt: editAgentPrompt.trim() || undefined,
          status: editStatus,
          steps: editSteps.map((s) => ({
            name: s.name,
            tool: s.tool || undefined,
            target: s.target || undefined,
          })),
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        if (res.status === 403) {
          setError("You don't have permission to edit this workflow.");
          setSaving(false);
          return;
        }
        throw new Error(errData.error || "Failed to save workflow");
      }
      // Refetch the full workflow to get complete data (triggers, steps, runs)
      const fetchRes = await fetch(`/api/workflows/${encodeURIComponent(id)}`, {
        credentials: "same-origin",
      });
      if (fetchRes.ok) {
        const data = await fetchRes.json();
        setWorkflow(data.workflow);
      }
      setEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save workflow");
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    if (workflow) {
      setEditName(workflow.name);
      setEditDescription(workflow.description ?? "");
      setEditAgentPrompt(workflow.agentPrompt ?? "");
      setEditStatus(workflow.status as "draft" | "active" | "completed" | "archived");
      setEditSteps(workflow.steps);
    }
    setEditing(false);
    setError("");
  };

  const startScheduleEdit = () => {
    if (!workflow) return;
    const trigger = workflow.workflowTriggers[0];
    setScheduleError("");
    setScheduleEditing(true);
    if (!trigger) {
      setScheduleType("manual");
      setSchedEnabled(true);
      return;
    }
    setSchedEnabled(trigger.enabled);
    if (trigger.maxRuns === 1) {
      setScheduleType("one_time");
      if (trigger.nextRunAt) {
        const d = new Date(trigger.nextRunAt);
        if (!Number.isNaN(d.getTime())) setSchedDateTime(toLocalDateTimeInput(d));
      }
      return;
    }
    const parsed = parseCron(trigger.cron);
    if (parsed && parsed.minutes.length === 1 && parsed.hours.length === 1) {
      const hour = parsed.hours[0];
      setScheduleType("daily");
      setSchedHour(hour % 12 === 0 ? 12 : hour % 12);
      setSchedMinute(parsed.minutes[0]);
      setSchedMeridiem(hour < 12 ? "AM" : "PM");
      return;
    }
    setScheduleType("custom");
    setSchedCron(trigger.cron);
  };

  const handleScheduleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workflow) return;
    setScheduleSaving(true);
    setScheduleError("");
    try {
      const schedule: Record<string, unknown> = {
        triggerType: scheduleType,
        enabled: schedEnabled,
      };
      if (scheduleType === "daily") {
        const hour24 =
          schedMeridiem === "AM"
            ? schedHour === 12
              ? 0
              : schedHour
            : schedHour === 12
              ? 12
              : schedHour + 12;
        schedule.dailyTime = `${pad2(hour24)}:${pad2(schedMinute)}`;
      } else if (scheduleType === "one_time") {
        if (!schedDateTime) {
          setScheduleError("Pick a date and time.");
          return;
        }
        const dt = new Date(schedDateTime);
        if (Number.isNaN(dt.getTime()) || dt <= new Date()) {
          setScheduleError("Pick a future date and time.");
          return;
        }
        schedule.oneTimeDateTime = dt.toISOString();
      } else if (scheduleType === "custom") {
        if (!schedCron.trim()) {
          setScheduleError("Enter a cron expression.");
          return;
        }
        schedule.cron = schedCron.trim();
      }

      const res = await fetch(`/api/workflows/${encodeURIComponent(id)}`, {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ schedule }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to save schedule");

      const fetchRes = await fetch(`/api/workflows/${encodeURIComponent(id)}`, {
        credentials: "same-origin",
      });
      if (fetchRes.ok) {
        const fresh = await fetchRes.json();
        setWorkflow(fresh.workflow);
      }
      setScheduleEditing(false);
    } catch (err) {
      setScheduleError(err instanceof Error ? err.message : "Failed to save schedule");
    } finally {
      setScheduleSaving(false);
    }
  };

  const handleAddStep = () => {
    setEditSteps([...editSteps, { name: "", tool: undefined, target: undefined }]);
  };

  const handleRemoveStep = (index: number) => {
    setEditSteps(editSteps.filter((_, i) => i !== index));
  };

  const handleStepNameChange = (index: number, value: string) => {
    setEditSteps(editSteps.map((s, i) => (i === index ? { ...s, name: value } : s)));
  };

  const handleStepToolChange = (index: number, value: string) => {
    setEditSteps(editSteps.map((s, i) => (i === index ? { ...s, tool: value || undefined } : s)));
  };

  const handleStepTargetChange = (index: number, value: string) => {
    setEditSteps(editSteps.map((s, i) => (i === index ? { ...s, target: value || undefined } : s)));
  };

  if (loading) {
    return (
      <section className="py-8">
        <p className="text-sm text-fg-muted">Loading workflow…</p>
      </section>
    );
  }

  if (!workflow) {
    return (
      <section className="py-8">
        <p className="text-sm text-fg-muted">{error || "Workflow not found"}</p>
        <Link
          href="/dashboard/workflows"
          className="text-xs font-mono text-brand-600 hover:text-brand-400"
        >
          ← All workflows
        </Link>
      </section>
    );
  }

  const headerActions = (
    <div className="mb-4 flex items-center gap-3">
      <Link
        href="/dashboard/workflows"
        className="text-xs font-mono text-fg-muted hover:text-fg"
      >
        ← All workflows
      </Link>
      <span className="flex-1" />
      {editing ? (
        <button
          type="button"
          onClick={handleCancel}
          className="rounded border border-border bg-bg px-4 py-2 text-sm font-mono text-fg hover:bg-bg-elevated"
        >
          Cancel
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="rounded bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-500"
        >
          Edit
        </button>
      )}
    </div>
  );

  const scheduleHour24 =
    schedMeridiem === "AM"
      ? schedHour === 12 ? 0 : schedHour
      : schedHour === 12 ? 12 : schedHour + 12;

  const schedulePreview =
    scheduleType === "daily"
      ? `Runs daily at ${formatTime12(scheduleHour24, schedMinute)}`
      : scheduleType === "one_time"
        ? schedDateTime && !Number.isNaN(new Date(schedDateTime).getTime())
          ? `Runs once at ${new Date(schedDateTime).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short", hour12: true })}`
          : "Pick a date and time."
        : scheduleType === "custom"
          ? `Custom schedule: ${schedCron || "(none)"}`
          : "Manual only — no schedule.";

  const triggerPanel = (
    <div className="border-t border-border/50 pt-6 mt-6">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-sm font-mono text-fg-muted uppercase tracking-wider">
          {workflow.workflowTriggers.length > 0 ? "Triggers" : "Manual only"}
        </h2>
        {!scheduleEditing && (
          <button
            type="button"
            onClick={startScheduleEdit}
            className="rounded border border-border bg-bg-elevated px-3 py-1.5 text-xs font-mono text-fg hover:bg-bg"
          >
            Edit schedule
          </button>
        )}
      </div>

      {scheduleEditing && (
        <form
          onSubmit={handleScheduleSave}
          className="mb-4 space-y-3 rounded-lg border border-brand-600/30 bg-bg p-4"
        >
          <div>
            <label className="mb-1 block text-xs font-mono text-fg-muted">Schedule type</label>
            <select
              value={scheduleType}
              onChange={(e) => setScheduleType(e.target.value as "daily" | "one_time" | "custom" | "manual")}
              className="w-full rounded border border-border bg-bg px-3 py-2 text-sm font-mono text-fg"
            >
              <option value="daily">Daily (12-hour clock)</option>
              <option value="one_time">One time</option>
              <option value="custom">Custom cron</option>
              <option value="manual">Manual only</option>
            </select>
          </div>

          {scheduleType === "daily" && (
            <div className="flex flex-wrap items-end gap-2">
              <div>
                <label className="mb-1 block text-xs font-mono text-fg-muted">Hour</label>
                <select
                  value={schedHour}
                  onChange={(e) => setSchedHour(Number(e.target.value))}
                  className="rounded border border-border bg-bg px-2 py-2 text-sm font-mono text-fg"
                >
                  {Array.from({ length: 12 }, (_, i) => i + 1).map((h) => (
                    <option key={h} value={h}>{h}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-mono text-fg-muted">Minute</label>
                <select
                  value={schedMinute}
                  onChange={(e) => setSchedMinute(Number(e.target.value))}
                  className="rounded border border-border bg-bg px-2 py-2 text-sm font-mono text-fg"
                >
                  {Array.from({ length: 60 }, (_, i) => i).map((m) => (
                    <option key={m} value={m}>{pad2(m)}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-mono text-fg-muted">AM/PM</label>
                <select
                  value={schedMeridiem}
                  onChange={(e) => setSchedMeridiem(e.target.value as "AM" | "PM")}
                  className="rounded border border-border bg-bg px-2 py-2 text-sm font-mono text-fg"
                >
                  <option value="AM">AM</option>
                  <option value="PM">PM</option>
                </select>
              </div>
              <p className="pb-2 text-xs font-mono text-brand-600 dark:text-brand-400">{schedulePreview}</p>
            </div>
          )}

          {scheduleType === "one_time" && (
            <div>
              <label className="mb-1 block text-xs font-mono text-fg-muted">Run once at</label>
              <input
                type="datetime-local"
                value={schedDateTime}
                onChange={(e) => setSchedDateTime(e.target.value)}
                className="w-full rounded border border-border bg-bg px-3 py-2 text-sm font-mono text-fg"
              />
              <p className="mt-1 text-xs font-mono text-brand-600 dark:text-brand-400">{schedulePreview}</p>
            </div>
          )}

          {scheduleType === "custom" && (
            <div>
              <label className="mb-1 block text-xs font-mono text-fg-muted">Cron (5-field)</label>
              <input
                type="text"
                value={schedCron}
                onChange={(e) => setSchedCron(e.target.value)}
                placeholder="10 12 * * *"
                className="w-full rounded border border-border bg-bg px-3 py-2 text-sm font-mono text-fg"
              />
              <p className="mt-1 text-xs font-mono text-fg-muted">
                Example: <span className="text-fg">10 12 * * *</span> = daily at 12:10 PM.
              </p>
            </div>
          )}

          <label className="flex items-center gap-2 text-xs font-mono text-fg-muted">
            <input
              type="checkbox"
              checked={schedEnabled}
              onChange={(e) => setSchedEnabled(e.target.checked)}
            />
            Enabled
          </label>

          <p className="text-[11px] font-mono text-fg-muted">
            Times use the server timezone (Europe/Berlin, currently UTC+1 — same as your Mac in winter).
          </p>

          {scheduleError && <p className="text-xs font-mono text-severity-critical">{scheduleError}</p>}

          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={scheduleSaving}
              className="rounded border border-brand-600 bg-brand-600 px-3 py-1.5 text-xs font-mono font-bold text-white hover:bg-brand-500 disabled:opacity-60"
            >
              {scheduleSaving ? "Saving…" : "Save schedule"}
            </button>
            <button
              type="button"
              onClick={() => {
                setScheduleEditing(false);
                setScheduleError("");
              }}
              className="rounded border border-border bg-bg-elevated px-3 py-1.5 text-xs font-mono text-fg hover:bg-bg"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {workflow.workflowTriggers.length === 0 ? (
        <p className="text-sm text-fg-muted">
          No scheduled triggers. This workflow runs only when triggered manually.
        </p>
      ) : (
        <div className="space-y-3">
          {workflow.workflowTriggers.map((trigger) => (
            <div
              key={trigger.id}
              className="rounded-lg border border-border/50 bg-bg-elevated p-4"
            >
              <div className="flex items-start gap-3">
                <span
                  className={
                    trigger.enabled
                      ? "mt-1.5 h-2 w-2 flex-shrink-0 rounded-full bg-severity-low"
                      : "mt-1.5 h-2 w-2 flex-shrink-0 rounded-full bg-severity-critical"
                  }
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="text-sm font-mono text-fg">
                    {describeCron(trigger.cron)}
                  </div>
                  <div className="text-xs font-mono text-fg-muted">
                    {trigger.cron} · {trigger.enabled ? "enabled" : "disabled"}
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-mono text-fg-muted">
                    <span>
                      Runs: {trigger.runsDone}
                      {trigger.maxRuns === -1 ? " / unlimited" : ` / ${trigger.maxRuns}`}
                    </span>
                    <span>Next: {formatDateTime(trigger.nextRunAt)}</span>
                    <span>Last: {formatDateTime(trigger.lastRunAt)}</span>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  const runHistoryPanel = (
    <div className="border-t border-border/50 pt-6 mt-6">
      <h2 className="text-sm font-mono text-fg-muted uppercase tracking-wider mb-2">
        Run history
      </h2>
      {workflow.workflowRuns.length > 0 ? (
        <ol className="max-h-80 space-y-2 overflow-y-auto">
          {workflow.workflowRuns.slice(0, 20).map((run) => (
            <li
              key={run.id}
              className="flex items-start gap-3 rounded border border-border/40 px-3 py-2"
            >
              <span
                className={`mt-1.5 h-2 w-2 flex-shrink-0 rounded-full ${runDotClass(run.status)}`}
              />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-mono text-fg">{run.status}</div>
                <div className="text-[11px] font-mono text-fg-muted">
                  started {formatDateTime(run.startedAt)}
                  {run.endedAt ? ` · finished ${formatDateTime(run.endedAt)}` : ""}
                </div>
              </div>
              {run.sessionId ? (
                <Link
                  href={`/dashboard/agent?session=${encodeURIComponent(run.sessionId)}`}
                  className="text-xs font-mono text-brand-600 hover:text-brand-400"
                >
                  chat →
                </Link>
              ) : null}
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-fg-muted">No runs yet.</p>
      )}
    </div>
  );

  const viewMode = (
    <div className="space-y-4">
      <h1 className="text-2xl font-display font-bold tracking-tight">{workflow.name}</h1>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div>
          <div className="mb-1 text-xs font-mono uppercase tracking-wider text-fg-muted">
            Status
          </div>
          <span className="text-sm font-mono text-fg">{workflow.status}</span>
        </div>
        <div>
          <div className="mb-1 text-xs font-mono uppercase tracking-wider text-fg-muted">
            Created
          </div>
          <p className="text-sm font-mono text-fg">{formatDateTime(workflow.createdAt)}</p>
        </div>
        <div>
          <div className="mb-1 text-xs font-mono uppercase tracking-wider text-fg-muted">
            Last updated
          </div>
          <p className="text-sm font-mono text-fg">{formatDateTime(workflow.updatedAt)}</p>
        </div>
      </div>

      <div>
        <div className="mb-1 text-xs font-mono uppercase tracking-wider text-fg-muted">
          Description
        </div>
        <p className="text-sm font-mono text-fg">{workflow.description || "—"}</p>
      </div>

      <div>
        <div className="mb-1 text-xs font-mono uppercase tracking-wider text-fg-muted">
          Agent prompt
        </div>
        <p className="whitespace-pre-wrap text-sm font-mono text-fg">
          {workflow.agentPrompt || "—"}
        </p>
      </div>

      <div className="mt-6 border-t border-border/50 pt-6">
        <h2 className="mb-2 text-sm font-mono uppercase tracking-wider text-fg-muted">Steps</h2>
        {workflow.steps.length > 0 ? (
          <ol className="space-y-2">
            {workflow.steps.map((s, i) => (
              <li key={s.id ?? i} className="flex items-center gap-2">
                <span className="h-1 w-1 flex-shrink-0 rounded-full bg-fg-muted" />
                <span className="text-sm font-mono text-fg">{s.name}</span>
                {s.tool ? (
                  <span className="text-[10px] font-mono text-fg-muted">· {s.tool}</span>
                ) : null}
                {s.target ? (
                  <span className="text-[10px] font-mono text-fg-muted">· {s.target}</span>
                ) : null}
                {s.status ? (
                  <span className="ml-auto flex-shrink-0 text-[10px] font-mono text-fg-muted">
                    {s.status}
                  </span>
                ) : null}
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm italic text-fg-muted">No steps yet.</p>
        )}
      </div>

      {triggerPanel}
      {runHistoryPanel}
    </div>
  );

  const editMode = (
    <form onSubmit={handleSave} className="space-y-6">
      <div>
        <label className="mb-1 block text-xs font-mono text-fg-muted">Workflow name</label>
        <input
          type="text"
          value={editName}
          onChange={(e) => setEditName(e.target.value)}
          className="w-full rounded border border-border bg-bg px-3 py-2 text-sm font-mono text-fg"
          required
        />
      </div>
      <div>
        <label className="mb-1 block text-xs font-mono text-fg-muted">Description</label>
        <textarea
          value={editDescription}
          onChange={(e) => setEditDescription(e.target.value)}
          rows={3}
          className="w-full rounded border border-border bg-bg px-3 py-2 text-sm font-mono text-fg"
        />
      </div>
      <div>
        <label className="mb-1 block text-xs font-mono text-fg-muted">Agent prompt</label>
        <textarea
          value={editAgentPrompt}
          onChange={(e) => setEditAgentPrompt(e.target.value)}
          rows={4}
          className="w-full rounded border border-border bg-bg px-3 py-2 text-sm font-mono text-fg"
        />
      </div>
      <div>
        <label className="mb-1 block text-xs font-mono text-fg-muted">Status</label>
        <select
          value={editStatus}
          onChange={(e) => setEditStatus(e.target.value as "draft" | "active" | "completed" | "archived")}
          className="w-full rounded border border-border bg-bg px-3 py-2 text-sm font-mono text-fg"
        >
          <option value="draft">Draft</option>
          <option value="active">Active</option>
          <option value="completed">Completed</option>
          <option value="archived">Archived</option>
        </select>
      </div>
      <div>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-display font-bold">Steps</h2>
          <button
            type="button"
            onClick={handleAddStep}
            className="rounded border border-border bg-bg-elevated px-2 py-1 text-xs font-mono text-fg hover:bg-bg"
          >
            + Add step
          </button>
        </div>
        {editSteps.length === 0 ? (
          <p className="text-sm italic text-fg-muted">No steps yet. Add one above.</p>
        ) : (
          <div className="space-y-3">
            {editSteps.map((step, i) => (
              <div
                key={step.id ?? i}
                className="grid grid-cols-1 items-end gap-3 rounded-lg border border-border/50 p-3 md:grid-cols-4"
              >
                <div className="col-span-1 md:col-span-2">
                  <label className="mb-1 block text-xs font-mono text-fg-muted">Step name</label>
                  <input
                    type="text"
                    value={step.name}
                    onChange={(e) => handleStepNameChange(i, e.target.value)}
                    className="w-full rounded border border-border bg-bg px-2 py-1.5 text-xs font-mono text-fg"
                    required
                  />
                </div>
                <div className="col-span-1">
                  <label className="mb-1 block text-xs font-mono text-fg-muted">Tool</label>
                  <input
                    type="text"
                    value={step.tool ?? ""}
                    onChange={(e) => handleStepToolChange(i, e.target.value)}
                    placeholder="e.g. shell"
                    className="w-full rounded border border-border bg-bg px-2 py-1.5 text-xs font-mono text-fg"
                  />
                </div>
                <div className="col-span-1">
                  <label className="mb-1 block text-xs font-mono text-fg-muted">Target</label>
                  <input
                    type="text"
                    value={step.target ?? ""}
                    onChange={(e) => handleStepTargetChange(i, e.target.value)}
                    placeholder="optional"
                    className="w-full rounded border border-border bg-bg px-2 py-1.5 text-xs font-mono text-fg"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => handleRemoveStep(i)}
                  className="rounded border border-severity-critical/40 bg-bg-elevated px-2 py-1.5 text-[10px] font-mono text-severity-critical hover:bg-severity-critical/20"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={saving}
          className="rounded border border-brand-600 bg-brand-600 px-4 py-2 text-sm font-mono font-bold text-white disabled:opacity-60 hover:bg-brand-500"
        >
          {saving ? "Saving…" : "Save changes"}
        </button>
        <button
          type="button"
          onClick={handleCancel}
          disabled={saving}
          className="rounded border border-border bg-bg-elevated px-4 py-2 text-sm font-mono text-fg disabled:opacity-60 hover:bg-bg"
        >
          Cancel
        </button>
      </div>
      {error ? (
        <div className="rounded border border-severity-critical/30 bg-severity-critical/10 p-3 text-sm text-severity-critical">
          {error}
        </div>
      ) : null}
    </form>
  );

  return (
    <section className="py-8">
      {headerActions}
      {editing ? editMode : viewMode}
    </section>
  );
}
