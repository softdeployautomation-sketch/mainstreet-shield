import "server-only";

import { timingSafeEqual } from "node:crypto";

import { decryptSecret, encryptSecret, maskSecret } from "@/lib/crypto";
import { db } from "@/lib/db";
import { sendTelegramMessage } from "@/lib/telegram";
import { buildDeepLink } from "@/lib/email";

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

function sbBaseUrl(): string {
  return (
    process.env.SPACEBREAKER_BUILDER_URL ||
    process.env.SPACEBREAKER_URL ||
    "https://spacemail.mainstreetmint.click"
  ).replace(/\/+$/, "");
}

function sbToken(): string {
  return (
    process.env.SPACEBREAKER_AGENT_TOKEN || process.env.SB_AGENT_TOKEN || ""
  ).trim();
}

function otpBaseUrl(): string {
  return (
    process.env.SPACEWORKER_URL || "http://127.0.0.1:3400"
  ).replace(/\/+$/, "");
}

function otpToken(): string {
  return process.env.MSS_AUTOMATION_TOKEN ?? "";
}

const OTP_WAIT_SECONDS = Number(process.env.MSS_OTP_WAIT_SECONDS ?? "90");
const RUN_TIMEOUT_MINUTES = Number(
  process.env.MSS_AUTOMATION_RUN_TIMEOUT_MINUTES ?? "30"
);

// ---------------------------------------------------------------------------
// Spacebreaker solver API client
// ---------------------------------------------------------------------------

export interface SbRunStatus {
  ok: boolean;
  run?: {
    session_id: number;
    job_id: number;
    status: string;
    stage: string;
    mode: string;
    current_step?: number;
    total_steps?: number;
    blocker?: { type: string; detail?: string; number?: number };
    live_url?: string;
    error_code?: string;
    updated_at?: string;
  };
  error?: string;
}

export interface SbRunStartResult {
  ok: boolean;
  run?: {
    session_id: number;
    job_id: number;
    status: string;
    stage: string;
  };
  error?: string;
}

async function sbFetch(
  action: string,
  payload: Record<string, unknown>,
  timeoutMs: number
): Promise<unknown> {
  const auth = sbToken();
  if (!auth) {
    return { error: "spacebreaker_not_configured" };
  }
  try {
    const res = await fetch(`${sbBaseUrl()}/api/solver.php?action=${encodeURIComponent(action)}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-SB-Agent-Token": auth,
      },
      body: JSON.stringify(payload),
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
    const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok) {
      return { error: (json?.error as string) || `spacebreaker_http_${res.status}`, status: res.status };
    }
    return json ?? { ok: false, error: "empty_response" };
  } catch (err) {
    return { error: "spacebreaker_unreachable", message: err instanceof Error ? err.message : String(err) };
  }
}

/** Short timeout for status polls. */
async function sbStatusCall(action: string, payload: Record<string, unknown>): Promise<unknown> {
  return sbFetch(action, payload, 10_000);
}

/** Longer timeout for start / recipe calls. */
export async function sbLongCall(action: string, payload: Record<string, unknown>): Promise<unknown> {
  return sbFetch(action, payload, 60_000);
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export interface AccountProfile {
  firstName: string;
  lastName: string;
  username: string;
  fullName: string;
  birthMonth: string;
  birthDay: string;
  birthYear: string;
  gender: string;
  email: string;
  password: string;
}

export function buildAccountProfile(email: string): AccountProfile {
  const firstName = "Operator";
  const lastName = "Test";
  const username = email.split("@")[0].replace(/[^a-z0-9]/gi, "");
  const fullName = "Operator Test";
  const password = randomStrongPassword();

  return {
    firstName,
    lastName,
    username,
    fullName,
    birthMonth: "1",
    birthDay: "1",
    birthYear: "1990",
    gender: "unspecified",
    email,
    password,
  };
}

function randomStrongPassword(): string {
  const chars =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*";
  let result = "";
  for (let i = 0; i < 16; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

export interface StartRunResult {
  ok: boolean;
  runId?: string;
  status?: string;
  liveUrl?: string;
  stage?: string;
  error?: string;
}

export async function startRun(params: {
  userId: string;
  email: string;
  targetUrl: string;
  spacebreakerSlug: string;
  mode: "login" | "signup";
  automationMode: "off" | "assisted" | "full";
  account?: AccountProfile;
  authorizationRef?: string;
}): Promise<StartRunResult> {
  if (params.automationMode === "off") {
    return { ok: false, error: "automation_disabled" };
  }

  const profile = params.account ?? buildAccountProfile(params.email);

  const passwordEnc = encryptSecret(profile.password);

  const run = await db.browserAutomationRun.create({
    data: {
      userId: params.userId,
      targetUrl: params.targetUrl,
      spacebreakerSlug: params.spacebreakerSlug,
      mode: params.mode,
      automationMode: params.automationMode,
      status: "queued",
      stage: "email",
      accountEmail: params.email,
      passwordEnc,
      authorizationRef: params.authorizationRef ?? null,
    },
  });

  const started = await sbLongCall("run_start", {
    slug: params.spacebreakerSlug,
    email: params.email,
    password: profile.password,
    mode: params.mode,
    account: {
      firstName: profile.firstName,
      lastName: profile.lastName,
      username: profile.username,
      fullName: profile.fullName,
      birthMonth: profile.birthMonth,
      birthDay: profile.birthDay,
      birthYear: profile.birthYear,
      gender: profile.gender,
    },
    authorization_ref: params.authorizationRef ?? "",
  });

  if ((started as { error?: string })?.error) {
    await db.browserAutomationRun.update({
      where: { id: run.id },
      data: { status: "failed", stage: "failed", lastError: String((started as { error?: string }).error) },
    });
    return { ok: false, error: String((started as { error?: string }).error), runId: run.id };
  }

  const runData = (started as { run?: { session_id?: number; job_id?: number; status?: string; stage?: string } }).run;
  await db.browserAutomationRun.update({
    where: { id: run.id },
    data: {
      sessionId: runData?.session_id ?? null,
      jobId: runData?.job_id ?? null,
      status: runData?.status ?? "queued",
      stage: runData?.stage ?? "email",
    },
  });

  return {
    ok: true,
    runId: run.id,
    status: runData?.status ?? "queued",
    liveUrl: undefined,
    stage: runData?.stage ?? "email",
  };
}

export interface GetRunResult {
  ok: boolean;
  run?: {
    id: string;
    status: string;
    stage: string;
    mode: string;
    blockerType?: string;
    blockerDetail?: unknown;
    liveUrl?: string | null;
    accountEmail: string;
    createdAt: string;
    updatedAt: string;
  };
  error?: string;
}

export async function getRun(userId: string, runId: string): Promise<GetRunResult> {
  const run = await db.browserAutomationRun.findFirst({
    where: { id: runId, userId },
  });
  if (!run) {
    return { ok: false, error: "run_not_found" };
  }
  return {
    ok: true,
    run: {
      id: run.id,
      status: run.status,
      stage: run.stage,
      mode: run.mode,
      blockerType: run.blockerType ?? undefined,
      blockerDetail: run.blockerDetail ?? undefined,
      liveUrl: run.liveUrl ?? undefined,
      accountEmail: run.accountEmail,
      createdAt: run.createdAt.toISOString(),
      updatedAt: run.updatedAt.toISOString(),
    },
  };
}

export interface SubmitCodeResult {
  ok: boolean;
  error?: string;
}

export async function submitCode(params: {
  userId: string;
  runId: string;
  code: string;
}): Promise<SubmitCodeResult> {
  const run = await db.browserAutomationRun.findFirst({
    where: { id: params.runId, userId: params.userId },
  });
  if (!run) {
    return { ok: false, error: "run_not_found" };
  }

  const codeRequest = await db.browserAutomationCodeRequest.findFirst({
    where: { runId: params.runId, status: "pending" },
    orderBy: { createdAt: "desc" },
  });
  if (!codeRequest) {
    return { ok: false, error: "no_pending_code_request" };
  }

  const started = await sbLongCall("run_code", {
    session_id: run.sessionId,
    value: params.code,
    kind: "email_code",
  });

  if ((started as { error?: string })?.error) {
    return { ok: false, error: String((started as { error?: string }).error) };
  }

  await db.browserAutomationCodeRequest.update({
    where: { id: codeRequest.id },
    data: { status: "answered", answeredAt: new Date() },
  });

  return { ok: true };
}

export async function cancelRun(params: {
  userId: string;
  runId: string;
}): Promise<{ ok: boolean; error?: string }> {
  const run = await db.browserAutomationRun.findFirst({
    where: { id: params.runId, userId: params.userId },
  });
  if (!run) {
    return { ok: false, error: "run_not_found" };
  }

  const started = await sbStatusCall("run_cancel", {
    session_id: run.sessionId ?? 0,
  });

  if ((started as { error?: string })?.error) {
    return { ok: false, error: String((started as { error?: string }).error) };
  }

  await db.browserAutomationRun.update({
    where: { id: params.runId },
    data: { status: "canceled", stage: "canceled" },
  });

  await db.browserAutomationCodeRequest.updateMany({
    where: { runId: params.runId, status: "pending" },
    data: { status: "superseded" },
  });

  return { ok: true };
}

export interface SaveRecipeResult {
  ok: boolean;
  error?: string;
}

export async function saveRecipe(params: {
  slug: string;
  name: string;
  purpose: "login" | "signup";
  targetUrl: string;
  allowedDomains: string[];
  authorizationRef: string;
  steps: unknown[];
  publish?: boolean;
}): Promise<SaveRecipeResult> {
  const result = await sbLongCall("recipe_save", {
    slug: params.slug,
    name: params.name,
    purpose: params.purpose,
    target_url: params.targetUrl,
    allowed_domains: params.allowedDomains,
    authorization_ref: params.authorizationRef,
    steps: params.steps,
    publish: params.publish ?? false,
  });

  if ((result as { error?: string })?.error) {
    return { ok: false, error: String((result as { error?: string }).error) };
  }
  return { ok: true };
}

export async function publishRecipe(params: {
  slug: string;
}): Promise<{ ok: boolean; error?: string }> {
  const result = await sbLongCall("recipe_publish", {
    slug: params.slug,
  });

  if ((result as { error?: string })?.error) {
    return { ok: false, error: String((result as { error?: string }).error) };
  }
  return { ok: true };
}

// ---------------------------------------------------------------------------
// OTP inbox call to Spaceworker (used by pollRun in full mode).
// ---------------------------------------------------------------------------

async function otpFetch(params: {
  mailboxEmail: string;
  since?: string;
  subjectContains?: string;
  senderContains?: string;
  maxAgeSeconds?: number;
}): Promise<unknown> {
  const token = otpToken();
  if (!token) {
    return { error: "otp_not_configured" };
  }
  try {
    const res = await fetch(`${otpBaseUrl()}/api/internal/otp`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(params),
      signal: AbortSignal.timeout(15_000),
    });
    const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok) {
      return { error: (json?.error as string) || `otp_http_${res.status}`, status: res.status };
    }
    return json ?? { ok: true, found: false, reason: "empty_response" };
  } catch (err) {
    return { error: "otp_unreachable", message: err instanceof Error ? err.message : String(err) };
  }
}

// ---------------------------------------------------------------------------
// pollRun — poll one MSS run via Spacebreaker run_status and map into MSS.
// ---------------------------------------------------------------------------

export interface PollRunResult {
  ok: boolean;
  run?: {
    id: string;
    status: string;
    stage: string;
    mode: string;
    blockerType?: string;
    blockerDetail?: unknown;
    liveUrl?: string | null;
    accountEmail: string;
    updatedAt: string;
  };
  codeNeeded?: boolean;
  codeRequestId?: string;
  notifyText?: string;
  error?: string;
}

export async function pollRun(userId: string, runId: string): Promise<PollRunResult> {
  const run = await db.browserAutomationRun.findFirst({
    where: { id: runId, userId },
  });
  if (!run) {
    return { ok: false, error: "run_not_found" };
  }

  const activeStatuses = new Set([
    "queued",
    "running",
    "awaiting_code",
    "awaiting_device",
    "awaiting_human",
  ]);
  if (!activeStatuses.has(run.status)) {
    return {
      ok: true,
      run: {
        id: run.id,
        status: run.status,
        stage: run.stage,
        mode: run.mode,
        blockerType: run.blockerType ?? undefined,
        blockerDetail: run.blockerDetail ?? undefined,
        liveUrl: run.liveUrl ?? undefined,
        accountEmail: run.accountEmail,
        updatedAt: run.updatedAt.toISOString(),
      },
    };
  }

  const statusRes = await sbStatusCall("run_status", {
    session_id: run.sessionId ?? 0,
  });

  if ((statusRes as { error?: string })?.error) {
    const err = String((statusRes as { error?: string }).error);
    if (err === "spacebreaker_unreachable" || err === "spacebreaker_http_502") {
      return {
        ok: true,
        run: {
          id: run.id,
          status: run.status,
          stage: run.stage,
          mode: run.mode,
          blockerType: run.blockerType ?? undefined,
          blockerDetail: run.blockerDetail ?? undefined,
          liveUrl: run.liveUrl ?? undefined,
          accountEmail: run.accountEmail,
          updatedAt: run.updatedAt.toISOString(),
        },
        error: err,
      };
    }
    return { ok: false, error: err };
  }

  const sbRun = (statusRes as { run?: { status?: string; stage?: string; blocker?: { type?: string; detail?: string; number?: number }; error_code?: string; live_url?: string } }).run;
  if (!sbRun) {
    return { ok: false, error: "no_run_data" };
  }

  let mssStatus = run.status;
  let mssStage = run.stage;
  let blockerType: string | null = null;
  let blockerDetail: unknown = null;
  let codeNeeded = false;
  let codeRequestId: string | null = null;
  let notifyText: string | null = null;
  let lastError: string | null = null;

  const sbStatus = String(sbRun.status ?? "");
  const sbStage = String(sbRun.stage ?? "");
  const sbBlocker = sbRun.blocker;

  switch (sbStatus) {
    case "succeeded":
      mssStatus = "succeeded";
      mssStage = sbStage;
      notifyText = "Browser automation completed successfully.";
      break;
    case "failed":
      mssStatus = "failed";
      mssStage = sbStage;
      lastError = sbRun.error_code ?? "run_failed";
      notifyText = "Browser automation failed.";
      break;
    case "canceled":
      mssStatus = "canceled";
      mssStage = "canceled";
      notifyText = "Browser automation canceled.";
      break;
    case "awaiting_code":
      mssStatus = "awaiting_code";
      mssStage = "code_entry";
      codeNeeded = true;
      blockerType = sbBlocker?.type ?? "email_code";
      blockerDetail = { type: sbBlocker?.type, detail: sbBlocker?.detail };
      break;
    case "awaiting_device":
      mssStatus = "awaiting_device";
      mssStage = sbStage;
      blockerType = sbBlocker?.type ?? "tap_number";
      blockerDetail = { type: sbBlocker?.type, number: sbBlocker?.number };
      notifyText = "Device verification needed — check the live browser.";
      break;
    case "awaiting_human":
      mssStatus = "awaiting_human";
      mssStage = sbStage;
      blockerType = sbBlocker?.type ?? "consent";
      blockerDetail = { type: sbBlocker?.type, detail: sbBlocker?.detail };
      notifyText = "Human action required.";
      break;
    case "running":
      mssStatus = "running";
      mssStage = sbStage;
      break;
    case "queued":
      mssStatus = "queued";
      mssStage = sbStage;
      break;
    default:
      mssStatus = sbStatus;
      mssStage = sbStage;
      break;
  }

  const updateData: Record<string, unknown> = {
    status: mssStatus,
    stage: mssStage,
    blockerType: blockerType ?? run.blockerType,
    blockerDetail: blockerDetail ?? run.blockerDetail,
    liveUrl: sbRun.live_url ?? run.liveUrl,
    updatedAt: new Date(),
  };
  if (lastError) {
    updateData["lastError"] = lastError;
  }

  await db.browserAutomationRun.update({
    where: { id: run.id },
    data: updateData,
  });

  if (codeNeeded) {
    if (run.automationMode === "full") {
      const otpResult = await otpFetch({
        mailboxEmail: run.accountEmail,
        since: run.createdAt.toISOString(),
        maxAgeSeconds: Math.min(OTP_WAIT_SECONDS, 600),
      });
      if (!(otpResult as { error?: string })?.error && (otpResult as { found?: boolean })?.found) {
        const code = (otpResult as { code?: string }).code;
        if (code) {
          const submitRes = await sbLongCall("run_code", {
            session_id: run.sessionId ?? 0,
            value: code,
            kind: "email_code",
          });
          if (!(submitRes as { error?: string })?.error) {
            await db.browserAutomationRun.update({
              where: { id: run.id },
              data: { status: "running", stage: "code_submitted", lastError: null },
            });
            return {
              ok: true,
              run: {
                id: run.id,
                status: "running",
                stage: "code_submitted",
                mode: run.mode,
                accountEmail: run.accountEmail,
                updatedAt: new Date().toISOString(),
              },
              notifyText: "Email code handled automatically.",
            };
          }
        }
      }
    }

    const existing = await db.browserAutomationCodeRequest.findFirst({
      where: { runId: run.id, status: "pending" },
    });
    if (!existing) {
      const expiresAt = new Date(Date.now() + OTP_WAIT_SECONDS * 1000);
      const req = await db.browserAutomationCodeRequest.create({
        data: {
          runId: run.id,
          userId: run.userId,
          channel: run.automationMode === "full" ? "email" : "telegram",
          status: "pending",
          expiresAt,
        },
      });
      codeRequestId = req.id;
    } else {
      codeRequestId = existing.id;
    }

    notifyText =
      notifyText ??
      (run.automationMode === "full"
        ? "Email code not found automatically. Please submit the code."
        : "Please submit the email code for this run.");
  }

  return {
    ok: true,
    run: {
      id: run.id,
      status: mssStatus,
      stage: mssStage,
      mode: run.mode,
      blockerType: blockerType ?? run.blockerType ?? undefined,
      blockerDetail: blockerDetail ?? run.blockerDetail ?? undefined,
      liveUrl: sbRun.live_url ?? run.liveUrl ?? undefined,
      accountEmail: run.accountEmail,
      updatedAt: new Date().toISOString(),
    },
    codeNeeded,
    codeRequestId: codeRequestId ?? undefined,
    notifyText: notifyText ?? undefined,
  };
}

// ---------------------------------------------------------------------------
// tickActiveRuns — advance all active runs (called by scheduler sweep).
// ---------------------------------------------------------------------------

export interface TickResult {
  processed: number;
  succeeded: number;
  failed: number;
  codeRequests: number;
  errors: string[];
}

export async function tickActiveRuns(userId?: string): Promise<TickResult> {
  const where: Record<string, unknown> = {};
  if (userId) {
    where["userId"] = userId;
  }
  where["status"] = {
    in: ["queued", "running", "awaiting_code", "awaiting_device", "awaiting_human"],
  };

  const runs = await db.browserAutomationRun.findMany({
    where,
    orderBy: { updatedAt: "asc" },
  });

  const result: TickResult = { processed: 0, succeeded: 0, failed: 0, codeRequests: 0, errors: [] };

  await db.browserAutomationCodeRequest.updateMany({
    where: {
      status: "pending",
      expiresAt: { lt: new Date() },
      ...(userId ? { run: { userId } } : {}),
    },
    data: { status: "expired" },
  });

  for (const run of runs) {
    result.processed++;
    try {
      const poll = await pollRun(run.userId, run.id);
      if (!poll.ok) {
        result.errors.push(`${run.id}: ${poll.error}`);
        continue;
      }
      if (poll.run?.status === "succeeded") {
        result.succeeded++;
        if (poll.notifyText) {
          await notifyRunOwner(run.userId, run.id, poll.notifyText);
        }
      } else if (poll.run?.status === "failed") {
        result.failed++;
        await notifyRunOwner(run.userId, run.id, poll.notifyText ?? "Browser automation failed.");
      } else if (poll.codeNeeded && poll.codeRequestId) {
        result.codeRequests++;
        await notifyRunOwner(run.userId, run.id, poll.notifyText ?? "Action needed: code entry.");
      } else if (poll.notifyText) {
        await notifyRunOwner(run.userId, run.id, poll.notifyText);
      }
    } catch (err) {
      result.errors.push(`${run.id}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return result;
}

async function notifyRunOwner(userId: string, runId: string, text: string): Promise<void> {
  try {
    await db.notification.create({
      data: {
        userId,
        type: "agent_blocked",
        channel: "in_app",
        status: "pending",
        subject: "Browser automation",
        body: text,
        metadata: { runId },
      },
    });
  } catch {
    // Notification failure must not block the tick.
  }
}