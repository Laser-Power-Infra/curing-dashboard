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
