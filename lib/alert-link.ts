// The link in a WhatsApp alert: "<alertId>.<signature>". The signature proves the link came from us,
// so the answer page needs no login and the person cannot answer someone else's alert.
import { createHmac, timingSafeEqual } from "node:crypto";

const sig = (id: string) => createHmac("sha256", process.env.AUTH_SECRET ?? "").update(`alert:${id}`).digest("base64url").slice(0, 22);

export const alertToken = (id: string) => `${id}.${sig(id)}`;

/** The alert id, or null when the link was changed or made up. */
export function alertIdFromToken(token: string): string | null {
  const [id, s, extra] = token.split(".");
  if (!id || !s || extra !== undefined || !process.env.AUTH_SECRET) return null;
  const a = Buffer.from(s);
  const b = Buffer.from(sig(id));
  return a.length === b.length && timingSafeEqual(a, b) ? id : null;
}

// --- Answers on the reply page --------------------------------------------------------------------
export const ANSWERS = ["ACK", "DONE", "HELP"] as const;
export type Answer = (typeof ANSWERS)[number];
/** Each answer can be given this many times; then its button is locked. */
export const ANSWER_LIMIT = 1;
export type AnswerTap = { answer: Answer; at: string; note: string | null };

/** The taps stored on an alert, oldest first. Anything malformed is dropped. */
export function answerTaps(json: unknown): AnswerTap[] {
  return Array.isArray(json) ? json.filter((t): t is AnswerTap => !!t && ANSWERS.includes(t.answer) && typeof t.at === "string") : [];
}
/** The tap of `answer` still waiting for its comment (older alerts allowed two taps: the latest one). */
export const openTap = (taps: AnswerTap[], answer: unknown) => taps.findLast((t) => t.answer === answer && !t.note);
export const ANSWER_LABEL: Record<Answer, string> = { ACK: "Received", DONE: "Action taken", HELP: "Need help" };
