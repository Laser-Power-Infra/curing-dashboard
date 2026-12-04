// Outgoing email (the transfer card) goes through n8n: workflow "Curing Dashboard – send mail (transfer card)"
// (OYileo2Pma2qwrsJ) receives it on a webhook and sends it from asmita@laser with Gmail.
// Env: N8N_MAIL_URL = the webhook's production URL, N8N_MAIL_KEY = the value of that webhook's header credential (x-api-key).

export type Mail = { to: string[]; cc?: string[]; subject: string; text: string; attachments?: { filename: string; content: Buffer }[] };
export type MailResult = { status: "SENT" | "SKIPPED" | "FAILED"; error: string | null };

export const mailConfigured = () => !!(process.env.N8N_MAIL_URL && process.env.N8N_MAIL_KEY);

/** Never throws: the result says whether the mail left. One attachment at most (the card PDF). */
export async function sendMail(m: Mail): Promise<MailResult> {
  if (!mailConfigured()) return { status: "SKIPPED", error: "Mail not configured (N8N_MAIL_URL, N8N_MAIL_KEY)" };
  const file = m.attachments?.[0];
  try {
    const res = await fetch(process.env.N8N_MAIL_URL!, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": process.env.N8N_MAIL_KEY! },
      body: JSON.stringify({ type: "curing", to: m.to, cc: m.cc ?? [], subject: m.subject, text: m.text, ...(file && { attachment: { filename: file.filename, contentBase64: file.content.toString("base64") } }) }),
      signal: AbortSignal.timeout(60_000),
    });
    const body = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
    if (res.ok && body?.ok) return { status: "SENT", error: null };
    return { status: "FAILED", error: `n8n ${res.status}: ${body?.error ?? res.statusText}`.slice(0, 500) };
  } catch (e) {
    return { status: "FAILED", error: (e instanceof Error ? e.message : String(e)).slice(0, 500) };
  }
}
