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