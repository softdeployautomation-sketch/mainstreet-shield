"use client";

import { memo, useCallback, useEffect, useRef, useState } from "react";
import { SquareTerminal } from "lucide-react";

import { ChatMarkdown } from "./chat/markdown";
import { ToolCard } from "./chat/tool-card";
import { ScanEventCard } from "./chat/scan-event-card";
import { SessionMenu } from "./chat/session-menu";
import { Composer } from "./chat/composer";
import { normalizeToolOutput } from "@/lib/terminal/format";
import type { AgentTerminalEvent } from "./terminal/terminal";

const TERMINAL_TOOLS = new Set([
  "run_commands",
  "run_command",
  "execute_command",
  "bash",
  "shell",
  "terminal",
]);

function terminalCommands(toolName: string, input: unknown): string[] {
  if (!TERMINAL_TOOLS.has(toolName)) return [];
  if (!input || typeof input !== "object") return [];
  const record = input as Record<string, unknown>;
  if (Array.isArray(record.commands)) {
    return record.commands
      .map((item) => {
        if (typeof item === "string") return item;
        if (item && typeof item === "object") {
          const entry = item as Record<string, unknown>;
          if (typeof entry.command === "string") {
            const args = Array.isArray(entry.args)
              ? entry.args.filter((arg): arg is string => typeof arg === "string")
              : [];
            return args.length > 0
              ? `${entry.command} ${args.join(" ")}`
              : entry.command;
          }
        }
        return null;
      })
      .filter((item): item is string => Boolean(item));
  }
  for (const key of ["command", "cmd", "script"]) {
    if (typeof record[key] === "string") return [record[key] as string];
  }
  return [];
}

// Tool output mirroring: render the human-facing result text only, never the
// raw `{ query, result }` wrapper JSON. See lib/terminal/format.ts.
function terminalOutput(output: unknown): string {
  return normalizeToolOutput(output);
}

interface ToolCall {
  toolName: string;
  input?: unknown;
  output?: unknown;
  isError?: boolean;
}

interface ScanEvent {
  type: "scan_started" | "scan_progress" | "scan_completed" | "scan_failed";
  message: string;
  taskId?: string;
  progress?: number | string;
  currentStep?: string;
  findings?: unknown[];
}

interface MessageBlock {
  type: "text" | "thinking" | "tool-call" | "tool-result" | "scan-event" | "file" | "agent-action" | "navigate";
  text?: string;
  thinking?: string;
  toolName?: string;
  input?: unknown;
  output?: unknown;
  isError?: boolean;
  eventType?: string;
  message?: string;
  taskId?: string;
  progress?: number | string;
  currentStep?: string;
  findings?: unknown[];
  fileName?: string;
  fileKind?: "image" | "file";
  fileDataUrl?: string;
  // Agent website action fields (Part A2)
  actionName?: string;
  actionStatus?: "pending" | "confirmation_required" | "completed" | "failed" | "unauthorized";
  actionInput?: unknown;
  actionOutput?: unknown;
  actionError?: string;
  actionRecordId?: string;
  actionRecordType?: string;
  actionDashboardUrl?: string;
  actionConfirmationRequired?: boolean;
  actionConfirmationId?: string;
  // Navigation fields (Part A3)
  navigateSection?: string;
  navigateUrl?: string;
  navigateLabel?: string;
  navigateRecordId?: string;
  navigateRecordType?: string;
}

interface Message {
  id: string;
  role: "user" | "assistant";
  blocks: MessageBlock[];
  status?: "in_progress" | "completed" | "failed" | "interrupted";
}

interface PendingFile {
  kind: "image" | "file";
  name: string;
  dataUrl: string;
  size: number;
  type: string;
}

// Attachment validation limits (client + server must stay in sync).
const MAX_FILES = 5;
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB per file
const MAX_TOTAL_SIZE = 25 * 1024 * 1024; // 25 MB total
const ALLOWED_MIME = [
  /^image\/(jpeg|png|gif|webp|svg\+xml)$/,
  /^application\/pdf$/,
  /^text\/(plain|markdown|css|html|javascript|json)$/,
  /^application\/(json|javascript)$/,
];

function mimeAllowed(type: string): boolean {
  return ALLOWED_MIME.some((re) => re.test(type));
}

// --- Agent website action whitelist (Part A2) ---
// Only these actions may be dispatched by the Agent through the frontend.
// Every endpoint maps to a real backend route from PARALLEL_INTEGRATION_CONTRACT.md.
// No arbitrary client-side API execution is permitted.
interface AgentActionDefinition {
  name: string;
  label: string;
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  endpoint: (input: unknown) => string;
  confirmationRequired: boolean;
  dashboardUrl?: (output: unknown) => string | null;
  recordType?: string;
  recordIdField?: string;
  bodyFromInput?: (input: unknown) => unknown;
}

const AGENT_ACTIONS: Record<string, AgentActionDefinition> = {
  // Assessment plans
  list_assessment_plans: {
    name: "list_assessment_plans",
    label: "List assessment plans",
    method: "GET",
    endpoint: () => "/api/mss/assessment/plans",
    confirmationRequired: false,
  },
  create_assessment_plan: {
    name: "create_assessment_plan",
    label: "Create assessment plan",
    method: "POST",
    endpoint: () => "/api/mss/assessment/plans",
    confirmationRequired: false,
    bodyFromInput: (input) => input,
  },
  get_assessment_plan: {
    name: "get_assessment_plan",
    label: "View assessment plan",
    method: "GET",
    endpoint: (input) => `/api/mss/assessment/plans/${String((input as { id?: string })?.id ?? "")}`,
    confirmationRequired: false,
    dashboardUrl: (output) => `/dashboard/assessments/${String((output as { id?: string })?.id ?? "")}`,
    recordType: "assessment_plan",
    recordIdField: "id",
  },
  update_assessment_plan_status: {
    name: "update_assessment_plan_status",
    label: "Update assessment plan status",
    method: "PATCH",
    endpoint: (input) => `/api/mss/assessment/plans/${String((input as { id?: string })?.id ?? "")}`,
    confirmationRequired: true,
    dashboardUrl: (output) => `/dashboard/assessments/${String((output as { id?: string })?.id ?? "")}`,
    recordType: "assessment_plan",
    recordIdField: "id",
    bodyFromInput: (input) => input,
  },
  request_plan_approval: {
    name: "request_plan_approval",
    label: "Request plan approval",
    method: "POST",
    endpoint: (input) => `/api/mss/assessment/plans/${String((input as { id?: string })?.id ?? "")}/approve-request`,
    confirmationRequired: true,
    dashboardUrl: (output) => `/dashboard/assessments/${String((output as { id?: string })?.id ?? "")}`,
    recordType: "assessment_plan",
    recordIdField: "id",
  },
  // Workflows
  list_workflows: {
    name: "list_workflows",
    label: "List workflows",
    method: "GET",
    endpoint: () => "/api/mss/workflows",
    confirmationRequired: false,
  },
  create_workflow: {
    name: "create_workflow",
    label: "Create workflow",
    method: "POST",
    endpoint: () => "/api/mss/workflows",
    confirmationRequired: false,
    dashboardUrl: (output) => `/dashboard/workflows/${String((output as { id?: string })?.id ?? "")}`,
    recordType: "workflow",
    recordIdField: "id",
    bodyFromInput: (input) => input,
  },
  get_workflow: {
    name: "get_workflow",
    label: "View workflow",
    method: "GET",
    endpoint: (input) => `/api/mss/workflows/${String((input as { id?: string })?.id ?? "")}`,
    confirmationRequired: false,
    dashboardUrl: (output) => `/dashboard/workflows/${String((output as { id?: string })?.id ?? "")}`,
    recordType: "workflow",
    recordIdField: "id",
  },
  update_workflow: {
    name: "update_workflow",
    label: "Update workflow",
    method: "POST",
    endpoint: (input) => `/api/mss/workflows/${String((input as { id?: string })?.id ?? "")}`,
    confirmationRequired: true,
    dashboardUrl: (output) => `/dashboard/workflows/${String((output as { id?: string })?.id ?? "")}`,
    recordType: "workflow",
    recordIdField: "id",
    bodyFromInput: (input) => input,
  },
  delete_workflow: {
    name: "delete_workflow",
    label: "Delete workflow",
    method: "DELETE",
    endpoint: (input) => `/api/mss/workflows/${String((input as { id?: string })?.id ?? "")}`,
    confirmationRequired: true,
    recordType: "workflow",
    recordIdField: "id",
  },
  // Programs
  get_program: {
    name: "get_program",
    label: "View program",
    method: "GET",
    endpoint: (input) => `/api/mss/programs/${String((input as { id?: string })?.id ?? "")}`,
    confirmationRequired: false,
  },
  create_program_plan: {
    name: "create_program_plan",
    label: "Create program plan",
    method: "POST",
    endpoint: (input) => `/api/mss/programs/${String((input as { id?: string })?.id ?? "")}/plan`,
    confirmationRequired: false,
    bodyFromInput: (input) => input,
  },
  get_program_next_action: {
    name: "get_program_next_action",
    label: "Get program next action",
    method: "GET",
    endpoint: (input) => `/api/mss/programs/${String((input as { id?: string })?.id ?? "")}/next-action`,
    confirmationRequired: false,
  },
  get_program_scope: {
    name: "get_program_scope",
    label: "Get program scope",
    method: "GET",
    endpoint: (input) => `/api/mss/programs/${String((input as { id?: string })?.id ?? "")}/scope`,
    confirmationRequired: false,
  },
};

// --- Navigation links for dashboard sections (Part A3) ---
// Sections the Agent can navigate the user to. These are client-side navigation
// only — no backend API call is made. Labels and URLs match existing dashboard pages.
const NAVIGATION_LINKS: Record<string, { label: string; url: string; recordType?: string }> = {
  assets: { label: "Assets", url: "/dashboard/assets", recordType: "asset" },
  assessments: { label: "Assessments", url: "/dashboard/assessments", recordType: "assessment" },
  findings: { label: "Findings", url: "/dashboard/findings", recordType: "finding" },
  evidence: { label: "Evidence", url: "/dashboard/evidence", recordType: "evidence" },
  workflows: { label: "Workflows", url: "/dashboard/workflows", recordType: "workflow" },
  reports: { label: "Reports", url: "/dashboard/reports", recordType: "report" },
  integrations: { label: "Integrations", url: "/dashboard/integrations", recordType: "integration" },
};

interface SessionRow {
  id: string;
  title?: string;
  status: string;
  startedAt: string;
}

interface SessionUsage {
  usage?: {
    inputTokens?: number;
    outputTokens?: number;
    cacheReadTokens?: number;
    cacheWriteTokens?: number;
    totalCost?: number;
  };
  aggregateUsage?: {
    inputTokens?: number;
    outputTokens?: number;
    cacheReadTokens?: number;
    cacheWriteTokens?: number;
    totalCost?: number;
  };
  contextTokens?: number;
  contextWindow?: number;
}

function formatTokenCount(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}k`;
  return String(Math.round(value));
}

// The model streams one assistant turn as many interleaved text/thinking
// segments. Merge each run of text+thinking between tool/action boundaries
// into a single thinking block and a single text block, so a turn renders as
// one response instead of one bubble per streamed fragment.
function coalesceTurnBlocks(blocks: MessageBlock[]): MessageBlock[] {
  const out: MessageBlock[] = [];
  let thinking = "";
  let text = "";
  const flush = () => {
    if (thinking.trim()) out.push({ type: "thinking", thinking });
    if (text.trim()) out.push({ type: "text", text });
    thinking = "";
    text = "";
  };
  for (const b of blocks) {
    if (b.type === "thinking") {
      const t = b.thinking ?? "";
      if (t) thinking += (thinking && !thinking.endsWith("\n") ? "\n" : "") + t;
    } else if (b.type === "text") {
      text += b.text ?? "";
    } else {
      flush();
      out.push(b);
    }
  }
  flush();
  return out;
}

function trimTrailingThinking(blocks: MessageBlock[]): MessageBlock[] {
  let lastNonThinking = -1;
  for (let i = 0; i < blocks.length; i++) {
    if (blocks[i].type !== "thinking") lastNonThinking = i;
  }
  if (lastNonThinking === -1 || lastNonThinking === blocks.length - 1) {
    return blocks;
  }
  return blocks.slice(0, lastNonThinking + 1);
}

function toMessages(data: { messages?: unknown[] }): Message[] {
  return ((data.messages ?? []) as any[]).map((m: any) => {
    const rawBlocks: MessageBlock[] = Array.isArray(m.blocks)
      ? m.blocks
      : m.content
        ? [{ type: "text", text: m.content }]
        : [];
    return {
      id: m.id ?? Math.random().toString(36),
      role: m.role,
      blocks:
        m.status === "completed"
          ? trimTrailingThinking(rawBlocks)
          : rawBlocks,
      ...(m.status ? { status: m.status } : {}),
    } as Message;
  });
}


// --- renderUnknown (Part A2) ---
// Safely renders an unknown value as a string for display in action cards.
function renderUnknown(value: unknown): string {
  if (typeof value === "string") return value;
  if (value === null || value === undefined) return "";
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

// --- AgentActionCard (Part A2) ---
// Renders an agent website action block: progress, result, dashboard link,
// and confirmation buttons for actions requiring human approval.
function AgentActionCard({
  block,
  onConfirm,
  onCancel,
}: {
  block: MessageBlock;
  onConfirm: (id: string) => void;
  onCancel: (id: string) => void;
}) {
  const actionName = block.actionName ?? "action";
  const status = block.actionStatus ?? "pending";
  const isPending = status === "pending" || status === "confirmation_required";
  const isCompleted = status === "completed";
  const isFailed = status === "failed";
  const isUnauthorized = status === "unauthorized";
  const confirmationId = block.actionConfirmationId ?? "";

  const statusLabel = (() => {
    if (status === "confirmation_required") return "Awaiting your confirmation";
    if (status === "pending") return "In progress";
    if (status === "completed") return "Completed";
    if (status === "failed") return "Failed";
    if (status === "unauthorized") return "Unauthorized";
    return status;
  })();

  const statusColor = (() => {
    if (status === "confirmation_required") return "text-severity-medium border-severity-medium/30 bg-severity-medium/10";
    if (status === "pending") return "text-fg-muted border-border bg-bg-elevated";
    if (status === "completed") return "text-severity-low border-severity-low/30 bg-severity-low/10";
    if (status === "failed") return "text-severity-critical border-severity-critical/30 bg-severity-critical/10";
    if (status === "unauthorized") return "text-purple-500 border-purple-500/30 bg-purple-900/10";
    return "text-fg-muted";
  })();

  const handleConfirm = () => {
    if (confirmationId) onConfirm(confirmationId);
  };

  const handleCancel = () => {
    if (confirmationId) onCancel(confirmationId);
  };

  const dashboardLink = block.actionDashboardUrl;
  const recordLabel = block.actionRecordType ? `${block.actionRecordType}: ${block.actionRecordId ?? "—"}` : null;

  return (
    <div
      className={`rounded-xl border p-3 text-sm mb-2 ${statusColor}`}
    >
      <div className="flex items-start gap-2 mb-1">
        <span className="font-mono font-bold text-xs uppercase tracking-wider">{actionName.replace(/_/g, " ")}</span>
        <span className="ml-auto text-xs font-mono">{statusLabel}</span>
      </div>

      {block.actionInput != null && (
        <div className="mb-2">
          <div className="text-[10px] text-fg-muted mb-1">Input</div>
          <div className="rounded border border-border/50 bg-bg-subtle px-2 py-1 text-xs font-mono text-fg-muted break-all max-w-full">
            {renderUnknown(block.actionInput)}
          </div>
        </div>
      )}

      {isCompleted && block.actionOutput != null && !block.actionError && (
        <div className="mb-2">
          <div className="text-[10px] text-fg-muted mb-1">Result</div>
          <div className="rounded border border-border/50 bg-bg-subtle px-2 py-1 text-xs font-mono text-fg break-all max-w-full">
            {renderUnknown(block.actionOutput)}
          </div>
        </div>
      )}

      {block.actionError && (
        <div className="mb-2">
          <div className="text-[10px] text-severity-critical mb-1">Error</div>
          <div className="rounded border border-severity-critical/30 bg-severity-critical/10 px-2 py-1 text-xs font-mono text-severity-critical break-all max-w-full">
            {block.actionError}
          </div>
        </div>
      )}

      {recordLabel && (
        <div className="mb-2">
          <div className="text-[10px] text-fg-muted mb-1">Record</div>
          <div className="rounded border border-border/50 bg-bg-subtle px-2 py-1 text-xs font-mono text-fg break-all max-w-full">
            {recordLabel}
          </div>
        </div>
      )}

      {dashboardLink && (
        <div className="mb-2">
          <a
            href={dashboardLink}
            className="rounded border border-brand-600/30 bg-brand-900/20 px-2 py-1 text-xs font-mono text-brand-400 hover:text-brand-300 dark:hover:text-brand-300"
            target="_blank"
            rel="noopener noreferrer"
            title={`Open ${recordLabel ?? actionName} in dashboard`}
          >
            Open in dashboard →
          </a>
        </div>
      )}

      {status === "confirmation_required" && (
        <div className="flex items-center gap-2 pt-2 border-t border-border/50">
          <button
            onClick={handleConfirm}
            className="rounded border border-severity-low/30 bg-severity-low/10 px-2 py-1 text-xs font-mono text-severity-low hover:bg-severity-low/20 disabled:opacity-60"
            title="Confirm and execute this action"
          >
            Confirm
          </button>
          <button
            onClick={handleCancel}
            className="rounded border border-severity-critical/30 bg-severity-critical/10 px-2 py-1 text-xs font-mono text-severity-critical hover:bg-severity-critical/20 disabled:opacity-60"
            title="Cancel this action"
          >
            Cancel
          </button>
        </div>
      )}

      {isPending && !block.actionConfirmationRequired && (
        <div className="text-xs font-mono text-fg-muted mt-1">Executing via backend…</div>
      )}
    </div>
  );
}

// --- NavCard (Part A3) ---
// Renders a navigation-only card linking to a dashboard section. No backend
// API call is made — this is purely client-side navigation to an existing page.
function NavCard({
  block,
}: {
  block: MessageBlock;
}) {
  const section = block.navigateSection ?? "section";
  const url = block.navigateUrl ?? "#";
  const label = block.navigateLabel ?? section;
  const recordId = block.navigateRecordId ?? null;
  const recordType = block.navigateRecordType ?? null;

  const link = recordId ? `${url}/${encodeURIComponent(recordId)}` : url;

  return (
    <div className="rounded-xl border p-3 text-sm mb-2 border-brand-600/30 bg-brand-900/10">
      <div className="flex items-start gap-2 mb-1">
        <span className="font-mono font-bold text-xs uppercase tracking-wider text-brand-400">
          Navigate
        </span>
        <span className="ml-auto text-xs font-mono text-fg-muted">{section}</span>
      </div>
      <div className="mb-2">
        <div className="text-[10px] text-fg-muted mb-1">Destination</div>
        <div className="rounded border border-border/50 bg-bg-subtle px-2 py-1 text-xs font-mono text-fg break-all max-w-full">
          {recordType ? `${recordType}: ${recordId}` : label}
        </div>
      </div>
      <a
        href={link}
        className="rounded border border-brand-600/30 bg-brand-900/20 px-2 py-1 text-xs font-mono text-brand-400 hover:text-brand-300 dark:hover:text-brand-300"
        target="_blank"
        rel="noopener noreferrer"
        title={`Open ${label} in dashboard`}
      >
        Open in dashboard →
      </a>
    </div>
  );
}

// --- MessageRow (memoized) ---
// Each transcript row is memoized so a streaming update to the active
// assistant message does not re-render the rest of the conversation.
const MessageRow = memo(function MessageRow({
  msg,
  onConfirm,
  onCancel,
}: {
  msg: Message;
  onConfirm: (id: string) => void;
  onCancel: (id: string) => void;
}) {
  const blocks = msg.role === "assistant" ? coalesceTurnBlocks(msg.blocks) : msg.blocks;
  return (
    <div
      className={`animate-fade-up flex flex-col gap-1 ${msg.role === "user" ? "justify-end" : "justify-start"}`}
    >
      {msg.role === "assistant" && (
        <>
          {blocks.map((block, i) => {
            if (block.type === "thinking") {
              return (
                <ToolCard
                  key={i}
                  toolName="thinking"
                  input={block.thinking}
                  output={block.thinking}
                />
              );
            }
            if (block.type === "tool-call" || block.type === "tool-result") {
              return (
                <ToolCard
                  key={i}
                  toolName={block.toolName ?? "tool"}
                  input={block.input}
                  output={block.output}
                  isError={block.isError}
                />
              );
            }
            if (block.type === "scan-event") {
              return (
                <ScanEventCard
                  key={i}
                  events={[
                    {
                      type: (block.eventType ?? "scan_progress") as
                        | "scan_started"
                        | "scan_progress"
                        | "scan_completed"
                        | "scan_failed",
                      message: block.message ?? "",
                    },
                  ]}
                />
              );
            }
            if (block.type === "file") {
              return (
                <div
                  key={i}
                  className="rounded-xl px-3 py-2 text-sm max-w-[80%] bg-bg-elevated border border-border text-fg"
                >
                  <div className="flex items-center gap-2 text-xs mb-1">
                    {block.fileKind === "image" ? "🖼️" : "📎"}
                    <span className="truncate max-w-[60vw]">{block.fileName}</span>
                  </div>
                  {block.fileKind === "image" && block.fileDataUrl && (
                    <img
                      src={block.fileDataUrl}
                      alt={block.fileName ?? ""}
                      className="max-w-[60vw] rounded border border-border"
                    />
                  )}
                </div>
              );
            }
            if (block.type === "agent-action") {
              return (
                <AgentActionCard
                  key={i}
                  block={block}
                  onConfirm={onConfirm}
                  onCancel={onCancel}
                />
              );
            }
            if (block.type === "navigate") {
              return <NavCard key={i} block={block} />;
            }
            if (block.type === "text") {
              return (
                <div
                  key={i}
                  className={`rounded-xl px-3 py-2 text-sm max-w-[80%] max-h-[50vh] overflow-y-auto overscroll-contain bg-bg-elevated border border-border text-fg`}
                >
                  <ChatMarkdown content={block.text ?? ""} />
                </div>
              );
            }
            return null;
          })}
          {msg.status === "in_progress" && (
            <div className="text-xs text-fg-muted font-mono px-1">
              Agent is working…
            </div>
          )}
          {msg.status === "interrupted" && (
            <div className="text-xs text-severity-medium font-mono px-1">
              [interrupted — send a message to continue]
            </div>
          )}
          {msg.status === "failed" && (
            <div className="text-xs text-severity-critical font-mono px-1">
              [turn failed]
            </div>
          )}
        </>
      )}
      {msg.role === "user" && (
        <div
          className={`rounded-xl px-3 py-2 text-sm max-w-[80%] max-h-[40vh] overflow-y-auto overscroll-contain bg-brand-600 text-white ml-auto`}
        >
          {msg.blocks.map((b, i) => {
            if (b.type === "text") {
              return <ChatMarkdown key={i} content={b.text ?? ""} />;
            }
            if (b.type === "file") {
              return (
                <div key={i} className="mt-2 flex items-center gap-2 text-xs">
                  {b.fileKind === "image" ? "🖼️" : "📎"}
                  <span className="truncate max-w-[60vw]">{b.fileName}</span>
                </div>
              );
            }
            return null;
          })}
        </div>
      )}
    </div>
  );
});

export interface AgentChatProps {
  terminalOpen?: boolean;
  onToggleTerminal?: () => void;
  onTerminalEvent?: (event: AgentTerminalEvent) => void;
  initialSessionId?: string;
  focusApprovalId?: string;
}

export function AgentChat({
  terminalOpen = false,
  onToggleTerminal,
  onTerminalEvent,
  initialSessionId,
  focusApprovalId,
}: AgentChatProps = {}) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [usage, setUsage] = useState<SessionUsage | null>(null);
  const [compacting, setCompacting] = useState(false);
  const [compactNotice, setCompactNotice] = useState<string | null>(null);
  const [compactError, setCompactError] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [sessionsError, setSessionsError] = useState<string | null>(null);
  const [sessionsPanelOpen, setSessionsPanelOpen] = useState(false);
  const [sessionTitle, setSessionTitle] = useState<string | null>(null);
  const [sessionLoading, setSessionLoading] = useState(false);
  const [pendingFiles, setPendingFiles] = useState<PendingFile[]>([]);
  const [modelId, setModelId] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const bottomSentinelRef = useRef<HTMLDivElement>(null);
  const jumpToLatestRef = useRef<HTMLButtonElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // Bumped on every session switch so stale message fetches are ignored.
  const sessionGenRef = useRef(0);
  // Pending requestAnimationFrame handle for auto-scroll.
  const scrollFrameRef = useRef<number | null>(null);
  // Set when the user explicitly starts a new chat, so the auto-load effect
  // doesn't immediately reopen the most recent conversation.
  const newChatRef = useRef(false);
  // Approval banner state.
  const [approvalNotification, setApprovalNotification] = useState<{
    id: string;
    action: string;
    target: string;
    risk: string;
    details: string;
    sessionId: string;
  } | null>(null);
  const [approvalDecided, setApprovalDecided] = useState<"approve" | "deny" | null>(null);
  const [approvalError, setApprovalError] = useState<string | null>(null);
  // WP1: scan_event bus subscription, tied to the open chat session.
  const eventSourceRef = useRef<EventSource | null>(null);
  const scanEventDedupeRef = useRef<Set<string>>(new Set());
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const backoffRef = useRef(1000); // ms, starts at 1s
  const busGenerationRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);
  const userScrolledRef = useRef(false);
  // Mirrors userScrolledRef for rendering the jump-to-latest control. The ref is
  // used inside scroll handlers; this state makes the button reactive.
  const [showJumpToLatest, setShowJumpToLatest] = useState(false);

  // --- Agent action state (Part A2) ---
  const [pendingConfirmations, setPendingConfirmations] = useState<Array<{
    id: string;
    actionName: string;
    label: string;
    input: unknown;
    confirmationId: string;
  }>>([]);

  const actionStatusRef = useRef<Map<string, "pending" | "confirmation_required" | "completed" | "failed" | "unauthorized">>(
    new Map(),
  );

  const readFileAsDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });

  // --- session list (A-0d previous-chat list) ------------------------------

  const fetchSessions = useCallback(async (): Promise<SessionRow[]> => {
    try {
      const res = await fetch("/api/mss/agent/sessions", {
        credentials: "same-origin",
      });
      if (!res.ok) {
        setSessionsError(`Failed to load sessions (${res.status})`);
        return [];
      }
      const data = await res.json();
      const rows = data.sessions ?? [];
      setSessions(rows);
      setSessionsError(null);
      return rows;
    } catch (err) {
      // B-2: surface session-list errors instead of silently swallowing them.
      setSessionsError(err instanceof Error ? err.message : "Failed to load sessions");
      return [];
    }
  }, []);

  const fetchUsage = useCallback(async (id: string) => {
    try {
      const res = await fetch(
        `/api/mss/agent/sessions/${encodeURIComponent(id)}/usage`,
        { credentials: "same-origin" },
      );
      if (!res.ok) {
        setUsage(null);
        return;
      }
      const data = (await res.json()) as SessionUsage;
      setUsage(data);
    } catch {
      setUsage(null);
    }
  }, []);

  // Refresh usage when switching sessions and whenever a turn finishes.
  useEffect(() => {
    setCompactNotice(null);
    setCompactError(null);
    if (!sessionId) {
      setUsage(null);
      return;
    }
    if (sending) return;
    void fetchUsage(sessionId);
  }, [sessionId, sending, fetchUsage]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const rows = await fetchSessions();
      // User clicked "New chat" — keep the empty conversation; only refresh the
      // session list, never auto-reopen the last one.
      if (newChatRef.current) return;
      // Preference: initialSessionId prop (from approval deep link) > stored
      // session (localStorage) > most recent session from DB.
      let targetId: string | null = null;
      let targetTitle: string | null = null;
      if (initialSessionId && !sessionId) {
        const found = rows.find((s) => s.id === initialSessionId);
        if (found) {
          targetId = initialSessionId;
          targetTitle = found.title ?? null;
          try {
            typeof localStorage !== "undefined" &&
              localStorage.setItem("mss_last_session", initialSessionId);
          } catch {
            // ignore storage errors
          }
        }
      } else {
        const storedSession = typeof localStorage !== "undefined"
          ? localStorage.getItem("mss_last_session")
          : null;
        if (storedSession) {
          const found = rows.find((s) => s.id === storedSession);
          if (found) {
            targetId = storedSession;
            targetTitle = found.title ?? null;
          }
        } else if (rows.length > 0) {
          targetId = rows[0].id;
          targetTitle = rows[0].title ?? null;
        }
      }
      if (!cancelled && targetId) {
          setSessionId(targetId);
          setSessionTitle(targetTitle);
          try {
            const res = await fetch(
              `/api/mss/agent/sessions/${encodeURIComponent(targetId)}/messages`,
              { credentials: "same-origin" },
            );
            if (res.ok) {
              const data = await res.json();
              setMessages(toMessages(data));
            }
          } catch {
            // swallow — session list still visible, user can click manually
          }
      }
      cancelled = true;
    })();
    return () => { cancelled = true; };
  }, [fetchSessions, sessionId, initialSessionId]);

  // --- fetch saved Cline modelId from settings -----------------------------

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/settings/cline", {
          credentials: "same-origin",
        });
        if (!res.ok || cancelled) return;
        const data = await res.json().catch(() => ({}));
        setModelId((data.settings?.clineModelId ?? "") as string);
      } catch {
        // swallow — modelId stays empty, Cline default will be used
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // --- approval banner: fetch the focused notification -----------------------

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!focusApprovalId || !sessionId) return;
      try {
        const res = await fetch(
          `/api/notifications?status=pending`,
          { credentials: "same-origin" },
        );
        if (!res.ok) return;
        const data = await res.json();
        const items = data.items ?? [];
        const n = items.find((item: { id: string }) => item.id === focusApprovalId);
        if (!n) return;
        const metadata = (n.metadata ?? {}) as Record<string, unknown>;
        setApprovalNotification({
          id: n.id,
          action: String(metadata.action ?? ""),
          target: String(metadata.target ?? ""),
          risk: String(metadata.risk ?? ""),
          details: String(metadata.details ?? n.body ?? ""),
          sessionId: String(metadata.sessionId ?? ""),
        });
      } catch {
        // swallow — banner will simply not appear
      }
    })();
    return () => { cancelled = true; };
  }, [focusApprovalId, sessionId]);

  const newChat = useCallback(() => {
    newChatRef.current = true;
    setMessages([]);
    setSessionId(null);
    setSessionTitle(null);
    setError("");
    setPendingFiles([]);
    setSessionsPanelOpen(false);
  }, []);

  const switchSession = useCallback(
    async (id: string) => {
      newChatRef.current = false;
      const generation = ++sessionGenRef.current;
      // Set the selected session and show an honest loading state immediately,
      // before any network round-trip, so switching never feels frozen.
      setSessionId(id);
      setSessionTitle(sessions.find((s) => s.id === id)?.title ?? null);
      setSessionsPanelOpen(false);
      setMessages([]);
      setError("");
      setSessionLoading(true);
      try {
        const res = await fetch(
          `/api/mss/agent/sessions/${encodeURIComponent(id)}/messages`,
          { credentials: "same-origin" },
        );
        if (generation !== sessionGenRef.current) return;
        if (!res.ok) {
          setError(`Failed to load conversation (${res.status})`);
          return;
        }
        const data = await res.json();
        if (generation !== sessionGenRef.current) return;
        setMessages(toMessages(data));
      } catch (err) {
        if (generation !== sessionGenRef.current) return;
        // B-3: surface session-switch errors instead of silently swallowing them.
        setError(err instanceof Error ? err.message : "Failed to load conversation");
      } finally {
        if (generation === sessionGenRef.current) setSessionLoading(false);
        // Refresh the session list in the background — never block the switch.
        void fetchSessions();
      }
    },
    [sessions, fetchSessions],
  );

  // --- session delete ------------------------------------------------------

  const deleteSession = useCallback(
    async (id: string) => {
      try {
        const res = await fetch(
          `/api/mss/agent/sessions/${encodeURIComponent(id)}`,
          {
            method: "DELETE",
            credentials: "same-origin",
          },
        );
        if (!res.ok) {
          setError(`Failed to delete conversation (${res.status})`);
          return;
        }
        setSessions((prev) => prev.filter((s) => s.id !== id));
        if (sessionId === id) {
          setSessionId(null);
          setSessionTitle(null);
          setMessages([]);
          setError("");
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to delete conversation");
      }
    },
    [sessionId],
  );

  // --- approval banner: approve / deny --------------------------------------

  const handleApprovalDecision = useCallback(
    async (decision: "approve" | "deny") => {
      if (!approvalNotification) return;
      setApprovalError(null);
      try {
        const res = await fetch(
          `/api/mss/agent/approvals/${encodeURIComponent(approvalNotification.id)}/decide`,
          {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ decision }),
          },
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setApprovalError(data.error || `Decision failed (${res.status})`);
          return;
        }
        if (data.alreadyDecided) {
          setApprovalDecided(decision);
          return;
        }
        setApprovalDecided(decision);
        if (decision === "approve" && data.resumed) {
          try {
            const res2 = await fetch(
              `/api/mss/agent/sessions/${encodeURIComponent(approvalNotification.sessionId)}/messages`,
              { credentials: "same-origin" },
            );
            if (res2.ok) {
              const data2 = await res2.json();
              setMessages(toMessages(data2));
            }
          } catch {
            // keep current view; server will stream the resumed turn
          }
        }
      } catch (err) {
        setApprovalError(err instanceof Error ? err.message : "Decision failed");
      }
    },
    [approvalNotification],
  );

  // --- file attach (A-0c) --------------------------------------------------

  const addFiles = useCallback(
    async (files: FileList | null) => {
      if (!files?.length) return;

      // Client-side validation (server mirrors these limits).
      const newItems: PendingFile[] = [];
      let totalNewSize = 0;
      for (const f of Array.from(files)) {
        if (!mimeAllowed(f.type)) {
          setError(`Unsupported file type: ${f.type || f.name}`);
          return;
        }
        if (f.size > MAX_FILE_SIZE) {
          setError(`File too large: ${f.name} (${(f.size / 1024 / 1024).toFixed(1)} MB, max 10 MB)`);
          return;
        }
        totalNewSize += f.size;
      }
      const pendingSize = pendingFiles.reduce((sum, p) => sum + p.size, 0);
      if (pendingSize + totalNewSize > MAX_TOTAL_SIZE) {
        setError(`Total attachment size exceeds ${MAX_TOTAL_SIZE / 1024 / 1024} MB limit`);
        return;
      }
      if (pendingFiles.length + files.length > MAX_FILES) {
        setError(`Maximum ${MAX_FILES} attachments per message`);
        return;
      }

      for (const f of Array.from(files)) {
        const dataUrl = await readFileAsDataUrl(f);
        newItems.push({
          kind: f.type.startsWith("image/") ? "image" : "file",
          name: f.name,
          dataUrl,
          size: f.size,
          type: f.type,
        });
      }
      setPendingFiles((prev) => [...prev, ...newItems]);
      fileInputRef.current!.value = "";
    },
    [pendingFiles],
  );

  const removeFile = useCallback((index: number) => {
    setPendingFiles((prev) => prev.filter((_, i) => i !== index));
  }, []);

  // --- Agent action dispatch: executeAgentAction (Part A2) ---
  const executeAgentAction = useCallback(
    async (actionName: string, input: unknown): Promise<void> => {
      const def = AGENT_ACTIONS[actionName];
      if (!def) {
        setError(`Unknown agent action: ${actionName}`);
        return;
      }
      const url = def.endpoint(input);
      const confirmationId = crypto.randomUUID();
      if (def.confirmationRequired) {
        setPendingConfirmations((prev) => [
          ...prev,
          { id: confirmationId, actionName, label: def.label, input, confirmationId },
        ]);
        actionStatusRef.current.set(confirmationId, "confirmation_required");
        const assistantId = Math.random().toString(36).slice(2, 10);
        const pendingBlock: MessageBlock = {
          type: "agent-action",
          actionName,
          actionStatus: "confirmation_required",
          actionInput: input,
          actionConfirmationRequired: true,
          actionConfirmationId: confirmationId,
        };
        setMessages((prev) => {
          const last = prev[prev.length - 1];
          if (last && last.role === "assistant" && last.status === "in_progress") {
            return [
              ...prev.slice(0, -1),
              { ...last, blocks: [...(last.blocks ?? []), pendingBlock] },
            ];
          }
          return [
            ...prev,
            { id: assistantId, role: "assistant", blocks: [pendingBlock], status: "in_progress" },
          ];
        });
        setError("");
        return;
      }
      actionStatusRef.current.set(confirmationId, "pending");
      try {
        const body = def.bodyFromInput ? def.bodyFromInput(input) : undefined;
        const res = await fetch(url, {
          method: def.method,
          credentials: "same-origin",
          headers: body ? { "Content-Type": "application/json" } : {},
          ...(body ? { body: JSON.stringify(body) } : {}),
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          const isUnauthorized = res.status === 401 || res.status === 403;
          const status: "failed" | "unauthorized" = isUnauthorized ? "unauthorized" : "failed";
          actionStatusRef.current.set(confirmationId, status);
          addAgentActionResultBlock(actionName, input, undefined, errData.error || `Action failed (${res.status})`, undefined, undefined, undefined, status);
          setError(isUnauthorized ? "Unauthorized — you do not have permission for this action." : (errData.error || `Agent action failed (${res.status})`));
          return;
        }
        const output = await res.json().catch(() => ({}));
        actionStatusRef.current.set(confirmationId, "completed");
        const dashboardUrl = def.dashboardUrl ? def.dashboardUrl(output) : null;
        const recordId = def.recordIdField ? (output as any)?.[def.recordIdField] : undefined;
        addAgentActionResultBlock(actionName, input, output, undefined, dashboardUrl, recordId, def.recordType);
        setError("");
      } catch (err) {
        actionStatusRef.current.set(confirmationId, "failed");
        addAgentActionResultBlock(actionName, input, undefined, err instanceof Error ? err.message : "Action failed");
        setError(err instanceof Error ? err.message : "Agent action failed");
      }
    },
    [],
  );

// --- Agent action result block (Part A2) ---
  const addAgentActionResultBlock = useCallback(
    (
      actionName: string,
      input: unknown,
      output: unknown,
      error: string | undefined,
      dashboardUrl?: string | null,
      recordId?: string,
      recordType?: string,
      actionStatus?: "pending" | "confirmation_required" | "completed" | "failed" | "unauthorized",
    ) => {
      const resultBlock: MessageBlock = {
        type: "agent-action",
        actionName,
        actionStatus: actionStatus ?? (error ? "failed" : "completed"),
        actionInput: input,
        actionOutput: output,
        actionError: error,
        actionRecordId: recordId,
        actionRecordType: recordType,
        actionDashboardUrl: dashboardUrl ?? undefined,
        actionConfirmationRequired: false,
      };
      setMessages((prev) => {
        const idx = prev.findLastIndex(
          (m) =>
            m.role === "assistant" &&
            m.blocks.some(
              (b) =>
                b.type === "agent-action" &&
                b.actionName === actionName &&
                (b.actionStatus === "pending" || b.actionStatus === "confirmation_required"),
            ),
        );
        if (idx === -1) {
          return [
            ...prev,
            {
              id: Math.random().toString(36).slice(2, 10),
              role: "assistant",
              blocks: [resultBlock],
              status: "completed",
            },
          ];
        }
        const msg = prev[idx];
        return [
          ...prev.slice(0, idx),
          {
            ...msg,
            blocks: msg.blocks.map((b) =>
              b.type === "agent-action" &&
              b.actionName === actionName &&
              (b.actionStatus === "pending" || b.actionStatus === "confirmation_required")
                ? resultBlock
                : b,
            ),
            status: error ? "failed" : "completed",
          },
          ...prev.slice(idx + 1),
        ];
      });
    },
    [],
  );

  // --- Agent action confirmation (Part A2) ---
  const confirmAgentAction = useCallback(
    (confirmationId: string) => {
      const pending = pendingConfirmations.find((p) => p.id === confirmationId);
      if (!pending) return;
      setPendingConfirmations((prev) => prev.filter((p) => p.id !== confirmationId));
      actionStatusRef.current.set(confirmationId, "pending");
      executeAgentAction(pending.actionName, pending.input);
    },
    [pendingConfirmations, executeAgentAction],
  );

  const cancelAgentAction = useCallback(
    (confirmationId: string) => {
      setPendingConfirmations((prev) => prev.filter((p) => p.id !== confirmationId));
      actionStatusRef.current.delete(confirmationId);
      setError("Action cancelled.");
    },
    [],
  );

  // Throttle auto-scroll to one write per animation frame. Preserve the
  // "user scrolled up => do not yank to bottom" behaviour.
  const scrollBottom = useCallback(() => {
    if (userScrolledRef.current) return;
    if (scrollFrameRef.current !== null) return;
    scrollFrameRef.current = requestAnimationFrame(() => {
      scrollFrameRef.current = null;
      const el = endRef.current;
      if (!el || userScrolledRef.current) return;
      el.scrollTop = el.scrollHeight;
    });
  }, []);

  useEffect(() => {
    return () => {
      if (scrollFrameRef.current !== null) {
        cancelAnimationFrame(scrollFrameRef.current);
        scrollFrameRef.current = null;
      }
    };
  }, []);

  const send = useCallback(async (draft: string) => {
    const text = draft.trim();
    if (sending) return;
    if (!text && pendingFiles.length === 0) return; // nothing to send
    setError("");

    const images = pendingFiles.filter((f) => f.kind === "image").map((f) => f.dataUrl);
    const files = pendingFiles.filter((f) => f.kind === "file").map((f) => f.dataUrl);

    // Build user message: text if present, plus file attachment blocks.
    const userBlocks: MessageBlock[] = [];
    if (text) userBlocks.push({ type: "text", text });
    for (const f of pendingFiles) {
      userBlocks.push({
        type: "file",
        fileName: f.name,
        fileKind: f.kind,
        fileDataUrl: f.dataUrl,
      });
    }

    const userMsg: Message = {
      id: Math.random().toString(36).slice(2, 10),
      role: "user",
      blocks: userBlocks,
    };
    setMessages((prev) => [...prev, userMsg]);
    scrollBottom();
    setSending(true);
    // NOTE: pendingFiles are NOT cleared here — they stay until the server
    // confirms success (kept on failure for retry). Cleared on "done".

    // Abort any in-flight stream before starting a new one.
    abortControllerRef.current?.abort();
    const ctrl = new AbortController();
    abortControllerRef.current = ctrl;

      const assistantId = Math.random().toString(36).slice(2, 10);
    try {
      const res = await fetch("/api/mss/agent/chat", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
        },
        signal: ctrl.signal,
        body: JSON.stringify({ message: text, sessionId, modelId, userImages: images, userFiles: files }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        if (errData.error === "connect_cline_first") {
          setError(
            errData.response ||
              "Connect your Cline account first (Settings → Cline → \"Log in to Cline\").",
          );
        } else {
          setError(errData.error || "Chat failed");
        }
        return;
      }

      let accumulatedBlocks: MessageBlock[] = [];

      // Optimistically add the assistant message so streaming can update it in place.
      const assistantMsg: Message = {
        id: assistantId,
        role: "assistant",
        blocks: [],
        status: "in_progress",
      };
      setMessages((prev) => [...prev, assistantMsg]);

      const reader = res.body!.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        // Parse SSE events from the buffered byte stream.
        let nlIdx: number;
        while ((nlIdx = buffer.indexOf("\n\n")) !== -1) {
          const block = buffer.slice(0, nlIdx);
          buffer = buffer.slice(nlIdx + 2);

          let eventType = "";
          let eventData = "";
          for (const line of block.split("\n")) {
            if (line.startsWith("event: ")) eventType = line.slice(7);
            else if (line.startsWith("data: ")) eventData = line.slice(6);
          }
          if (!eventData) continue;

          let payload: unknown;
          try {
            payload = JSON.parse(eventData);
          } catch {
            continue; // skip malformed SSE data
          }

          const p = payload as {
            delta?: string;
            reasoning?: string;
            end?: boolean;
            contentType?: string;
            toolName?: string;
            input?: unknown;
            output?: unknown;
            isError?: boolean;
            response?: string;
            thinking?: string[];
            sessionId?: string;
            clineReady?: boolean;
            message?: string;
            error?: string;
            scanType?: string;
            progress?: number | string;
            currentStep?: string;
            findings?: unknown[];
            taskId?: string;
            scanEvents?: ScanEvent[];
            // Agent action fields (Part A2)
            actionName?: string;
            actionStatus?: string;
            actionInput?: unknown;
            // Navigation fields (Part A3)
            navigateSection?: string;
            navigateRecordId?: string;
          };

          const cleanReasoning = (raw: string): string => {
            try {
              const parsed = JSON.parse(raw);
              if (parsed && typeof parsed.reasoning === "string") {
                return parsed.reasoning;
              }
              if (parsed && typeof parsed.text === "string") {
                return parsed.text;
              }
              return "";
            } catch {
              return raw.trim();
            }
          };

          if (eventType === "content") {
            if (typeof p.delta === "string") {
              const looksLikeProtocolEvent = (() => {
                const s = p.delta.trimStart();
                if (!s.startsWith("{")) return false;
                try {
                  const o = JSON.parse(s) as { type?: unknown };
                  return typeof o?.type === "string" &&
                    /^(content_start|content_end|content_update|iteration_start|iteration_end|usage|notice)$/.test(o.type);
                } catch {
                  return false;
                }
              })();
              if (looksLikeProtocolEvent) continue;
              const last = accumulatedBlocks[accumulatedBlocks.length - 1];
              if (last && last.type === "text") {
                last.text += p.delta;
              } else {
                accumulatedBlocks.push({ type: "text", text: p.delta });
              }
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId ? { ...m, blocks: [...accumulatedBlocks] } : m,
                ),
              );
              scrollBottom();
            }
          } else if (eventType === "thinking") {
            if (typeof p.reasoning === "string") {
              const cleaned = cleanReasoning(p.reasoning);
              if (cleaned.trim()) {
                const last = accumulatedBlocks[accumulatedBlocks.length - 1];
                if (last && last.type === "thinking") {
                  last.thinking = (last.thinking ?? "") + cleaned;
                } else {
                  accumulatedBlocks.push({ type: "thinking", thinking: cleaned });
                }
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === assistantId ? { ...m, blocks: [...accumulatedBlocks] } : m,
                  ),
                );
                scrollBottom();
              }
            }
          } else if (eventType === "content_start") {
            if (p.contentType === "reasoning" && typeof p.reasoning === "string") {
              const cleaned = cleanReasoning(p.reasoning);
              if (cleaned.trim()) {
                const last = accumulatedBlocks[accumulatedBlocks.length - 1];
                if (last && last.type === "thinking") {
                  last.thinking = (last.thinking ?? "") + cleaned;
                } else {
                  accumulatedBlocks.push({ type: "thinking", thinking: cleaned });
                }
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === assistantId ? { ...m, blocks: [...accumulatedBlocks] } : m,
                  ),
                );
                scrollBottom();
              }
            }
          } else if (eventType === "iteration_start") {
          } else if (eventType === "tool-call") {
            const mirrored = terminalCommands(
              typeof p.toolName === "string" ? p.toolName : "",
              p.input,
            );
            if (mirrored.length > 0) {
              onTerminalEvent?.({ kind: "command", commands: mirrored });
            }
            accumulatedBlocks.push({
              type: "tool-call",
              toolName: p.toolName ?? "tool",
              input: p.input,
              output: undefined,
              isError: undefined,
            });
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId ? { ...m, blocks: [...accumulatedBlocks] } : m,
              ),
            );
            scrollBottom();
          } else if (eventType === "tool-result") {
            if (
              typeof p.toolName === "string" &&
              TERMINAL_TOOLS.has(p.toolName)
            ) {
              onTerminalEvent?.({
                kind: "output",
                toolName: p.toolName,
                output: terminalOutput(p.output),
                isError: Boolean(p.isError),
              });
            }
            const merged = [...accumulatedBlocks];
            for (let i = merged.length - 1; i >= 0; i--) {
              if (
                merged[i].type === "tool-call" &&
                merged[i].toolName === p.toolName &&
                merged[i].output === undefined
              ) {
                merged[i] = {
                  ...merged[i],
                  output: p.output,
                  isError: p.isError,
                  type: "tool-result",
                };
                break;
              }
            }
            accumulatedBlocks = merged;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId ? { ...m, blocks: [...accumulatedBlocks] } : m,
              ),
            );
          } else if (eventType === "agent_action") {
            // Backend-proposed agent website action (Part A2).
            // Only actions in the AGENT_ACTIONS whitelist are accepted.
            const proposedAction = p.actionName as string;
            const proposedInput = p.input ?? {};
            const def = AGENT_ACTIONS[proposedAction];
            if (!def) {
              // Unknown action — ignore, do not execute arbitrary actions.
              continue;
            }
            const assistantId = Math.random().toString(36).slice(2, 10);
            const confirmationId = crypto.randomUUID();
            const pendingBlock: MessageBlock = {
              type: "agent-action",
              actionName: proposedAction,
              actionStatus: def.confirmationRequired ? "confirmation_required" : "pending",
              actionInput: proposedInput,
              actionConfirmationRequired: def.confirmationRequired,
              actionConfirmationId: confirmationId,
            };
            // If confirmation required, queue it.
            if (def.confirmationRequired) {
              setPendingConfirmations((prev) => [
                ...prev,
                { id: confirmationId, actionName: proposedAction, label: def.label, input: proposedInput, confirmationId },
              ]);
            } else {
              // Auto-execute non-confirmation actions through backend contract.
              executeAgentAction(proposedAction, proposedInput);
            }
            setMessages((prev) => {
              const last = prev[prev.length - 1];
              if (last && last.role === "assistant" && last.status === "in_progress") {
                return [
                  ...prev.slice(0, -1),
                  { ...last, blocks: [...(last.blocks ?? []), pendingBlock] },
                ];
              }
              return [
                ...prev,
                { id: assistantId, role: "assistant", blocks: [pendingBlock], status: "in_progress" },
              ];
            });
            scrollBottom();
          } else if (eventType === "navigate") {
            // Backend-proposed navigation to a dashboard section (Part A3).
            // Only sections in NAVIGATION_LINKS are accepted.
            const section = p.navigateSection as string;
            const link = NAVIGATION_LINKS[section];
            if (!link) {
              // Unknown section — ignore.
              continue;
            }
            const assistantId = Math.random().toString(36).slice(2, 10);
            const pendingBlock: MessageBlock = {
              type: "navigate",
              navigateSection: section,
              navigateUrl: link.url,
              navigateLabel: link.label,
              navigateRecordId: p.navigateRecordId ?? undefined,
              navigateRecordType: link.recordType,
            };
            setMessages((prev) => {
              const last = prev[prev.length - 1];
              if (last && last.role === "assistant" && last.status === "in_progress") {
                return [
                  ...prev.slice(0, -1),
                  { ...last, blocks: [...(last.blocks ?? []), pendingBlock] },
                ];
              }
              return [
                ...prev,
                { id: assistantId, role: "assistant", blocks: [pendingBlock], status: "in_progress" },
              ];
            });
            scrollBottom();
          } else if (
            eventType === "scan_started" ||
            eventType === "scan_progress" ||
            eventType === "scan_completed" ||
            eventType === "scan_failed"
          ) {
            accumulatedBlocks.push({
              type: "scan-event",
              eventType,
              message: p.message ?? "",
              ...(p.taskId !== undefined ? { taskId: p.taskId } : {}),
              ...(p.progress !== undefined ? { progress: p.progress } : {}),
              ...(p.currentStep !== undefined ? { currentStep: p.currentStep } : {}),
              ...(p.findings !== undefined ? { findings: p.findings } : {}),
            });
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId ? { ...m, blocks: [...accumulatedBlocks] } : m,
              ),
            );
            scrollBottom();
          } else if (eventType === "session") {
            // Early session announcement — written before the model runs so a
            // reload mid-turn can find this conversation again.
            if (p.sessionId) {
              const sid = p.sessionId;
              setSessionId(sid);
              try {
                localStorage.setItem("mss_last_session", sid);
              } catch {}
              setSessions((prev) => {
                if (prev.some((s) => s.id === sid)) return prev;
                return [
                  ...prev,
                  {
                    id: sid,
                    title: text.slice(0, 60),
                    status: "active",
                    startedAt: new Date().toISOString(),
                  },
                ];
              });
              if (!sessionTitle) setSessionTitle(text.slice(0, 60));
            }
          } else if (eventType === "done") {
            const completedBlocks = trimTrailingThinking(accumulatedBlocks);
            setMessages((prev) =>
              prev.map((m) => {
                if (m.id !== assistantId) return m;
                const hasText = completedBlocks.some(
                  (b) => b.type === "text" && (b.text ?? "").trim(),
                );
                return {
                  ...m,
                  status: "completed",
                  blocks:
                    p.response && !hasText
                      ? [...completedBlocks, { type: "text", text: p.response }]
                      : [...completedBlocks],
                };
              }));
            if (p.sessionId) {
              const newSessionId = p.sessionId;
              setSessionId(newSessionId);
              try { localStorage.setItem("mss_last_session", newSessionId); } catch {}
              setSessions((prev) => {
                if (prev.some((s) => s.id === newSessionId)) return prev;
                return [
                  ...prev,
                  {
                    id: newSessionId,
                    title: text.slice(0, 60),
                    status: "new",
                    startedAt: new Date().toISOString(),
                  },
                ];
              });
              await fetchSessions();
            }
            if (p.sessionId && !sessionTitle) setSessionTitle(text.slice(0, 60));
            // Reconcile with the persisted transcript so ordering/any turn that
            // completed while this page was loading matches the server.
            const sid = p.sessionId ?? sessionId;
            if (sid) {
              try {
                const res = await fetch(
                  `/api/mss/agent/sessions/${encodeURIComponent(sid)}/messages`,
                  { credentials: "same-origin" },
                );
                if (res.ok) {
                  const data = await res.json();
                  setMessages(toMessages(data));
                }
              } catch {
                // keep the streamed view
              }
            }
            // Attachments cleared only after successful send.
            setPendingFiles([]);
            scrollBottom();
          } else if (eventType === "error") {
            const nothingDelivered = accumulatedBlocks.length === 0;
            if (nothingDelivered) {
              setError(p.message || "Chat failed");
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId ? { ...m, status: "failed" } : m,
                ),
              );
            } else {
              // Keep whatever streamed before the error so context isn't lost.
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? { ...m, status: "interrupted", blocks: [...accumulatedBlocks] }
                    : m,
                ),
              );
            }
          } else {
            const maybeReasoning = (p as { reasoning?: string; text?: string; content?: string }).reasoning ?? (p as { reasoning?: string; text?: string; content?: string }).text;
            if (typeof maybeReasoning === "string") {
              const cleaned = cleanReasoning(maybeReasoning);
              if (cleaned.trim()) {
                const last = accumulatedBlocks[accumulatedBlocks.length - 1];
                if (last && last.type === "thinking") {
                  last.thinking = (last.thinking ?? "") + cleaned;
                } else {
                  accumulatedBlocks.push({ type: "thinking", thinking: cleaned });
                }
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === assistantId ? { ...m, blocks: [...accumulatedBlocks] } : m,
                  ),
                );
                scrollBottom();
              }
            }
          }
        }
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        // Stream was stopped by the user — mark it so the UI reflects it.
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? { ...m, blocks: [...(m.blocks ?? []), { type: "text", text: "\n\n[stopped]" }] }
              : m,
          ),
        );
        setError("");
      } else {
        setError(err instanceof Error ? err.message : "Failed to send message");
      }
    } finally {
      abortControllerRef.current = null;
      setSending(false);
    }
  }, [sending, sessionId, pendingFiles, modelId, sessionTitle, executeAgentAction, confirmAgentAction, cancelAgentAction, onTerminalEvent, scrollBottom]);

  const compactSession = useCallback(async () => {
    if (!sessionId || sending || compacting) return;
    setCompacting(true);
    setCompactNotice(null);
    setCompactError(null);
    try {
      const res = await fetch(
        `/api/mss/agent/sessions/${encodeURIComponent(sessionId)}/compact`,
        { method: "POST", credentials: "same-origin" },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.compacted !== true) {
        setCompactError(data.error || `Compaction failed (${res.status})`);
        return;
      }
      setCompactNotice("Context compacted");
      await fetchUsage(sessionId);
    } catch (err) {
      setCompactError(err instanceof Error ? err.message : "Compaction failed");
    } finally {
      setCompacting(false);
    }
  }, [sessionId, sending, compacting, fetchUsage]);

  const handleScroll = useCallback(() => {
    if (!endRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } = endRef.current;
    // Consider "at bottom" within 100px; beyond that, stop auto-scroll.
    const atBottom = scrollHeight - scrollTop - clientHeight <= 100;
    userScrolledRef.current = !atBottom;
    setShowJumpToLatest((prev) => (prev === !atBottom ? prev : !atBottom));
  }, []);

  const jumpToLatest = useCallback(() => {
    if (!endRef.current) return;
    userScrolledRef.current = false;
    setShowJumpToLatest(false);
    endRef.current.scrollTop = endRef.current.scrollHeight;
  }, []);

  useEffect(() => {
    scrollBottom();
  }, [messages, scrollBottom]);

  // Reload recovery: the server keeps running a turn after the page reloads.
  // If the loaded conversation has an in-flight assistant turn, poll until it
  // finalizes so the user sees the completed turn without another refresh.
  const hasInProgress = messages.some(
    (m) => m.role === "assistant" && m.status === "in_progress",
  );
  useEffect(() => {
    if (!sessionId || sending || !hasInProgress) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let attempts = 0;
    const tick = async () => {
      if (cancelled) return;
      attempts += 1;
      try {
        const res = await fetch(
          `/api/mss/agent/sessions/${encodeURIComponent(sessionId)}/messages`,
          { credentials: "same-origin" },
        );
        if (res.ok && !cancelled) {
          const data = await res.json();
          setMessages(toMessages(data));
        }
      } catch {
        // keep polling
      }
      if (!cancelled && attempts < 300) {
        timer = setTimeout(tick, 2000);
      }
    };
    timer = setTimeout(tick, 1500);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [sessionId, sending, hasInProgress]);

  // WP1: subscribe to the user's scan_event bus while a session is open.
  // Events are accepted only when event.sessionId === sessionId, so two
  // concurrent chats never leak scan chips into each other. Duplicates
  // arriving via both the in-turn stream and the bus are dropped by
  // taskId|type|message. Reconnects use capped exponential backoff (1s→15s);
  // the connection closes on unmount / session switch.
  useEffect(() => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    scanEventDedupeRef.current = new Set();
    backoffRef.current = 1000;

    if (!sessionId) return;

    const generation = ++busGenerationRef.current;

    const connect = (): void => {
      if (generation !== busGenerationRef.current) return;

      const es = new EventSource("/api/mss/agent/events");
      eventSourceRef.current = es;

      es.onmessage = (ev: MessageEvent): void => {
        if (generation !== busGenerationRef.current) return;

        let msg: unknown;
        try {
          msg = JSON.parse(ev.data);
        } catch {
          return; // skip heartbeat comments and malformed frames
        }

        const e = msg as {
          type?: string;
          sessionId?: string;
          taskId?: string;
          message?: string;
          progress?: number | string;
          currentStep?: string;
        } | null;
        if (!e || e.type !== "scan_event" || e.sessionId !== sessionId) return;

        const dedupeKey = `${e.taskId ?? ""}|${e.type ?? ""}|${e.message ?? ""}`;
        if (scanEventDedupeRef.current.has(dedupeKey)) return;
        scanEventDedupeRef.current.add(dedupeKey);
        if (scanEventDedupeRef.current.size > 1000) {
          scanEventDedupeRef.current.clear();
        }

        const scanEvent: ScanEvent = {
          type: e.type as ScanEvent["type"],
          message: e.message ?? "",
          ...(e.taskId ? { taskId: e.taskId } : {}),
          ...(e.progress !== undefined ? { progress: e.progress } : {}),
          ...(e.currentStep ? { currentStep: e.currentStep } : {}),
        };

        setMessages((prev) => {
          const last = prev[prev.length - 1];
          if (last && last.role === "assistant") {
            return [
              ...prev.slice(0, -1),
              {
                ...last,
                blocks: [
                  ...(last.blocks ?? []),
                  { type: "scan-event", eventType: "scan_progress", message: scanEvent.message },
                ],
              },
            ];
          }
          return [
            ...prev,
            {
              id: crypto.randomUUID(),
              role: "assistant",
              blocks: [{ type: "scan-event", eventType: "scan_progress", message: scanEvent.message }],
            },
          ];
        });
        scrollBottom();
      };

      es.onerror = (): void => {
        es.close();
        if (eventSourceRef.current === es) {
          eventSourceRef.current = null;
        }
        if (generation !== busGenerationRef.current) return;
        // Capped exponential backoff: 1s → 2s → … → 15s cap.
        reconnectTimerRef.current = setTimeout(() => {
          connect();
        }, backoffRef.current);
        backoffRef.current = Math.min(backoffRef.current * 2, 15_000);
      };
    };

    connect();

    return (): void => {
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
    };
  }, [sessionId]);

  const sessionLabel = sessionTitle || (sessionId ? "Chat" : "Sessions");

  // --- ApprovalBanner (Part D) ---------------------------------------------
  // Renders above the message list when a deep link focuses a pending
  // approval. Shows action/target/risk/details and Approve/Deny buttons.

  function ApprovalBanner() {
    if (!approvalNotification) return null;
    const decided = approvalDecided !== null;
    const isDeny = approvalDecided === "deny";

    const handleApprove = () => void handleApprovalDecision("approve");
    const handleDeny = () => void handleApprovalDecision("deny");

    return (
      <div
        className={`rounded-xl border p-3 mb-4 text-sm ${
          decided
            ? isDeny
              ? "border-severity-critical/30 bg-severity-critical/10 text-severity-critical/90"
              : "border-severity-low/30 bg-severity-low/10 text-severity-low/90"
            : "border-brand-600/30 bg-brand-900/20 text-brand-300"
        }`}
        role="alert"
      >
        <div className="flex items-start gap-2 mb-1">
          <span className="font-mono font-bold text-xs uppercase tracking-wider">
            Pending operator approval
          </span>
          {decided && (
            <span className="ml-auto text-xs font-mono">
              {isDeny ? "Denied" : "Approved — agent resuming…"}
            </span>
          )}
        </div>
        <div className="mb-2">
          <div className="text-[10px] text-fg/70 mb-1">Action</div>
          <div className="font-mono text-xs break-all">{approvalNotification.action}</div>
        </div>
        <div className="mb-2">
          <div className="text-[10px] text-fg/70 mb-1">Target</div>
          <div className="font-mono text-xs break-all">{approvalNotification.target}</div>
        </div>
        <div className="mb-2">
          <div className="text-[10px] text-fg/70 mb-1">Risk</div>
          <div className="font-mono text-xs">{approvalNotification.risk}</div>
        </div>
        {approvalNotification.details && (
          <div className="mb-2">
            <div className="text-[10px] text-fg/70 mb-1">Details</div>
            <div className="rounded border border-border/50 bg-bg-subtle px-2 py-1 text-xs text-fg break-all max-w-full">
              {approvalNotification.details}
            </div>
          </div>
        )}
        {decided ? (
          <div className="text-xs font-mono mt-1">
            {isDeny
              ? "Action denied by operator. The agent will not proceed."
              : "Action approved. The agent is resuming the session."}
          </div>
        ) : (
          <div className="flex items-center gap-2 pt-2 border-t border-border/50">
            <button
              onClick={handleApprove}
              disabled={decided}
              className="rounded border border-severity-low/30 bg-severity-low/10 px-3 py-1.5 text-xs font-mono text-severity-low hover:bg-severity-low/20 disabled:opacity-60 disabled:cursor-not-allowed"
              title="Approve and resume the agent"
            >
              Approve
            </button>
            <button
              onClick={handleDeny}
              disabled={decided}
              className="rounded border border-severity-critical/30 bg-severity-critical/10 px-3 py-1.5 text-xs font-mono text-severity-critical hover:bg-severity-critical/20 disabled:opacity-60 disabled:cursor-not-allowed"
              title="Deny the action"
            >
              Deny
            </button>
            {approvalError && (
              <span className="ml-auto text-xs text-severity-critical font-mono">
                {approvalError}
              </span>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center gap-2 mb-2 px-2">
        <span className="status-led w-2 h-2 rounded-full bg-severity-low text-severity-low" />
        <span className="text-xs font-mono font-bold text-fg">MSS Agent</span>
        <span className="text-xs text-fg-muted">· Lab Console · Cline-powered</span>
        {onToggleTerminal && (
          <button
            type="button"
            onClick={onToggleTerminal}
            aria-pressed={terminalOpen}
            className={`pressable ml-auto inline-flex items-center gap-1.5 rounded border px-2 py-1 text-[10px] font-mono ${
              terminalOpen
                ? "border-brand-500/40 bg-brand-500/10 text-brand-600 dark:text-brand-300"
                : "border-border bg-bg-elevated text-fg-muted hover:text-fg"
            }`}
            title={terminalOpen ? "Hide terminal" : "Open terminal"}
          >
            <SquareTerminal className="h-3.5 w-3.5" aria-hidden="true" />
            Terminal
          </button>
        )}
      </div>

      {/* Header controls: new chat + session switcher + attach (A-0c + A-0d) */}
      <div className="flex items-center gap-2 px-2 mb-1">
        <button
          onClick={newChat}
          title="New chat"
          className="pressable rounded border border-border bg-bg-elevated px-2 py-1.5 text-xs font-mono text-fg hover:bg-surface-hover disabled:opacity-60"
          disabled={sending}
        >
          + New
        </button>
        <button
          onClick={() => setSessionsPanelOpen((p) => !p)}
          title={sessionLabel}
          className="pressable inline-flex max-w-[9.5rem] items-center overflow-hidden rounded border border-border bg-bg-elevated px-2 py-1.5 text-xs font-mono text-fg hover:bg-surface-hover disabled:opacity-60"
          disabled={sending}
        >
          <span className="truncate">{sessionLabel}</span>
        </button>
        <label
          className={`pressable rounded border border-border bg-bg-elevated px-2 py-1.5 text-xs font-mono text-fg hover:bg-surface-hover ${
            sending || pendingFiles.length > 0 ? "opacity-60 cursor-not-allowed" : "cursor-pointer"
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/*,.pdf,.txt,.md,.json,.csv,.ts,.tsx,.js,.jsx"
            onChange={(e) => void addFiles(e.target.files)}
            style={{ display: "none" }}
          />
          + Attach
        </label>
        {pendingFiles.length > 0 && (
          <button
            onClick={() => setPendingFiles([])}
            className="rounded border border-severity-critical/40 bg-severity-critical/10 px-2 py-1.5 text-xs text-severity-critical"
            title="Clear attachments"
          >
            clear
          </button>
        )}
{/* Context usage meter (A-0e) -- real SDK usage/context when available */}
      <div className="flex items-center gap-2 px-2 text-xs text-fg-muted">
        <span>Ctx: </span>
        <span
          id="usage-meter"
          className="font-mono"
          title={
            usage
              ? `input ${formatTokenCount(usage.aggregateUsage?.inputTokens ?? usage.usage?.inputTokens ?? 0)} · output ${formatTokenCount(usage.aggregateUsage?.outputTokens ?? usage.usage?.outputTokens ?? 0)} · cost $${(usage.aggregateUsage?.totalCost ?? usage.usage?.totalCost ?? 0).toFixed(4)}`
              : undefined
          }
        >
          {!sessionId
            ? "no session"
            : usage?.contextTokens != null
              ? `${formatTokenCount(usage.contextTokens)}${usage.contextWindow ? ` / ${formatTokenCount(usage.contextWindow)} (${Math.round((usage.contextTokens / usage.contextWindow) * 100)}%)` : " tokens"}`
              : "—"}
        </span>
        {compactNotice && <span className="text-fg-muted">{compactNotice}</span>}
        {compactError && (
          <span className="text-severity-critical">{compactError}</span>
        )}
      </div>

      {/* Compact button (A-0f) -- manual compaction via Cline compaction state */}
      <button
        onClick={() => void compactSession()}
        disabled={!sessionId || sending || compacting}
        title={
          sending
            ? "Wait for the current turn to finish"
            : !sessionId
              ? "Start a chat first"
              : "Compact this session's working context"
        }
        className="rounded border border-border bg-bg-elevated px-2 py-1.5 text-xs font-mono text-fg hover:bg-surface-hover disabled:opacity-60"
      >
        {compacting ? "Compacting…" : "Compact"}
      </button>
      </div>

      {/* Session switcher panel (A-0d) */}
      {sessionsPanelOpen && (
        <SessionMenu
          sessions={sessions.filter((s) => !s.title?.startsWith("Workflow run "))}
          activeSessionId={sessionId}
          onSelect={switchSession}
          onNewChat={newChat}
          onClose={() => setSessionsPanelOpen(false)}
        />
      )}

      {approvalNotification && approvalDecided === null && (
        <ApprovalBanner />
      )}

      {/* Messages scroller — full-height, composer outside */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 space-y-4" ref={endRef} onScroll={handleScroll}>
        {sessionLoading && (
          <div className="text-xs text-fg-muted text-center mt-10" role="status">
            Loading conversation…
          </div>
        )}
        {!sessionLoading && messages.length === 0 && (
          <div className="text-xs text-fg-muted text-center mt-10">
            Ask the MSS Agent about security research, VM commands, or workflows.
          </div>
        )}
        {messages.map((msg) => (
          <MessageRow
            key={msg.id}
            msg={msg}
            onConfirm={confirmAgentAction}
            onCancel={cancelAgentAction}
          />
        ))}
        {error && (
          <div className="rounded bg-severity-critical/10 border border-severity-critical/30 p-3 text-sm text-severity-critical ml-0">
            {error}
          </div>
        )}
        {/* Bottom sentinel — anchors scroll-position detection */}
        <div ref={bottomSentinelRef} className="h-[1px] w-full" />
      </div>
      {/* Jump to latest — appears only when scrolled away from bottom */}
      {showJumpToLatest && (
        <button
          ref={jumpToLatestRef}
          onClick={jumpToLatest}
          className="fixed bottom-6 right-6 z-50 rounded-full border border-border bg-bg-elevated px-3 py-1.5 text-xs font-mono text-fg shadow-lg hover:bg-bg-subtle"
          title="Jump to latest"
        >
          Jump to latest
        </button>
      )}
      {/* Pending attachment chips (A-0c) */}
      {pendingFiles.length > 0 && (
        <div className="flex gap-2 p-2 overflow-x-auto bg-bg-subtle/60 border-t border-border">
          {pendingFiles.map((f, i) => (
            <div
              key={i}
              className="flex items-center gap-1.5 rounded border border-border bg-bg-elevated px-2 py-1 text-[10px] text-fg"
            >
              <span className="w-3 h-3 rounded-full border border-border">
                {f.kind === "image" ? "🖼️" : "📎"}
              </span>
              <span className="truncate max-w-[30vw]">{f.name}</span>
              <button
                onClick={() => removeFile(i)}
                className="text-fg-muted hover:text-severity-critical"
                title="Remove"
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Input row */}
      <Composer
        onSend={send}
        onStop={() => abortControllerRef.current?.abort()}
        onAttach={() => void fileInputRef.current?.click()}
        sending={sending}
        pendingFiles={pendingFiles}
        onRemoveFile={removeFile}
      />
    </div>
  );
}
