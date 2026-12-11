import { Resend } from "resend";

function senderName(fromAgent?: boolean): string {
  return fromAgent ? "MSS Agent" : "Mainstreet";
}

function parseEmailFrom(raw: string, fromAgent?: boolean): string {
  const match = raw.match(/^(.+)<([^>]+)>$/);
  if (match) {
    const display = match[1].trim();
    const address = match[2].trim();
    return `${display} <${address}>`;
  }
  const address = raw.trim();
  return `${senderName(fromAgent)} <${address}>`;
}

function getResend(): Resend | null {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return null;
  return new Resend(apiKey);
}

/** Build an absolute deep-link URL from NEXTAUTH_URL (fallback to localhost). */
export function buildDeepLink(path: string, params: Record<string, string>): string {
  const base = (process.env.NEXTAUTH_URL ?? "http://localhost:3000").replace(/\/$/, "");
  const qs = Object.entries(params)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join("&");
  return `${base}${path}${qs ? `?${qs}` : ""}`;
}

/** Email template for a human-approval request (autonomy OFF / hard stop). */
export function approvalRequestEmail({
  action,
  target,
  details,
  risk,
  deepLink,
}: {
  action: string;
  target?: string;
  details: string;
  risk: string;
  deepLink: string;
}): string {
  return `
<!DOCTYPE html>
<html>
  <body style="font-family: system-ui, -apple-system, sans-serif; line-height: 1.5; color: #1f2933;">
    <h2 style="color: #b45309;">MSS Agent — Approval Required</h2>
    <p>The MSS Agent requests your approval before proceeding:</p>
    <table style="border-collapse: collapse; margin: 1rem 0;">
      <tr><td style="padding: 4px 8px; font-weight: 600;">Action</td><td style="padding: 4px 8px;">${escapeHtml(action)}</td></tr>
      <tr><td style="padding: 4px 8px; font-weight: 600;">Target</td><td style="padding: 4px 8px;">${escapeHtml(target ?? "—")}</td></tr>
      <tr><td style="padding: 4px 8px; font-weight: 600;">Risk</td><td style="padding: 4px 8px; text-transform: uppercase; font-size: 0.875rem; font-weight: 600;">${escapeHtml(risk)}</td></tr>
      <tr><td style="padding: 4px 8px; font-weight: 600;">Details</td><td style="padding: 4px 8px;">${escapeHtml(details)}</td></tr>
    </table>
    <p>Hard-stop actions (scope change, PII, DoS, shell/RCE) always require your approval, regardless of autonomy setting.</p>
    <p>
      <a href="${escapeHtml(deepLink)}" style="display: inline-block; background: #2563eb; color: #fff; padding: 10px 16px; border-radius: 6px; text-decoration: none; font-weight: 600;">Review &amp; Decide →</a>
    </p>
    <p style="font-size: 0.875rem; color: #6b7280;">If the link does not work, open: ${escapeHtml(deepLink)}</p>
  </body>
</html>
`.trim();
}

/** Email template for an autonomous-action FYI (autonomy ON). */
export function autonomousActionEmail({
  action,
  target,
  details,
  risk,
  deepLink,
}: {
  action: string;
  target?: string;
  details: string;
  risk: string;
  deepLink: string;
}): string {
  return `
<!DOCTYPE html>
<html>
  <body style="font-family: system-ui, -apple-system, sans-serif; line-height: 1.5; color: #1f2933;">
    <h2 style="color: #15803d;">MSS Agent — Autonomous Action Taken</h2>
    <p>The MSS Agent has proceeded autonomously with the following action:</p>
    <table style="border-collapse: collapse; margin: 1rem 0;">
      <tr><td style="padding: 4px 8px; font-weight: 600;">Action</td><td style="padding: 4px 8px;">${escapeHtml(action)}</td></tr>
      <tr><td style="padding: 4px 8px; font-weight: 600;">Target</td><td style="padding: 4px 8px;">${escapeHtml(target ?? "—")}</td></tr>
      <tr><td style="padding: 4px 8px; font-weight: 600;">Risk</td><td style="padding: 4px 8px; text-transform: uppercase; font-size: 0.875rem; font-weight: 600;">${escapeHtml(risk)}</td></tr>
      <tr><td style="padding: 4px 8px; font-weight: 600;">Details</td><td style="padding: 4px 8px;">${escapeHtml(details)}</td></tr>
    </table>
    <p>You received this FYI because agent autonomy is enabled. No action is required on your part.</p>
    <p>
      <a href="${escapeHtml(deepLink)}" style="display: inline-block; background: #2563eb; color: #fff; padding: 10px 16px; border-radius: 6px; text-decoration: none; font-weight: 600;">View Session →</a>
    </p>
    <p style="font-size: 0.875rem; color: #6b7280;">If the link does not work, open: ${escapeHtml(deepLink)}</p>
  </body>
</html>
`.trim();
}

/**
 * Hard-stop classifier: actions that always require a human decision,
 * regardless of the autonomy setting.
 *
 * Hard stops (per §6 of the autonomy spec):
 * - scope change / asset not in the current scope snapshot
 * - PII beyond necessity
 * - any DoS-adjacent or flooding behavior
 * - any code/shell execution on a target (minimal read-only proof only)
 * - report submission
 *
 * Returns true when the action must always go through `mss_request_human_decision`
 * in `mode: "ask"` semantics, even if `autonomousEnabled` is true.
 */
export function isHardStopAction({
  action,
  target,
  details,
  risk,
}: {
  action: string;
  target?: string;
  details?: string;
  risk?: string;
}): boolean {
  const haystack = `${action} ${target ?? ""} ${details ?? ""}`.toLowerCase();

  // Scope change / out-of-scope asset
  if (
    /scope change|out.of.scope|add.*to scope|remove.*from scope|modify scope/.test(haystack)
  ) {
    return true;
  }

  // PII beyond necessity
  if (
    /pii|personally identifiable|ssn|social security|credit card|password|secret|token|api key|private key/.test(
      haystack,
    )
  ) {
    return true;
  }

  // DoS-adjacent or flooding behavior
  if (
    /dos|denial of service|flood|flooding|amplification|loop.*request|spam.*request/.test(haystack)
  ) {
    return true;
  }

  // Code/shell execution on a target
  if (
    /shell|exec|execute|rce|remote code|command injection|run command|run script|bash|sh -c|powershell|cmd\.exe/.test(
      haystack,
    )
  ) {
    return true;
  }

  // Report submission
  if (/submit.*report|file.*report|report submission|send.*report/.test(haystack)) {
    return true;
  }

  return false;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

export async function sendEmail({
  to,
  subject,
  html,
  fromAgent = false,
}: {
  to: string;
  subject: string;
  html: string;
  fromAgent?: boolean;
}): Promise<{ ok: boolean; error?: string; id?: string }> {
  const resend = getResend();
  if (!resend) {
    return { ok: false, error: "resend_not_configured" };
  }
  const emailFrom = process.env.EMAIL_FROM;
  if (!emailFrom) {
    return { ok: false, error: "email_from_not_configured" };
  }
  try {
    const { data, error } = await resend.emails.send({
      from: parseEmailFrom(emailFrom, fromAgent),
      to: [to],
      subject,
      html,
    });
    if (error) {
      return { ok: false, error: String(error) };
    }
    return { ok: true, id: data?.id };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}