// KGP HT Core Transfer Card – what goes in each cell (MD guide v1, 30-Nov-2026, §4–§6). Pure: no database, no AI.
// Every cell is a database value, a formula result, or a fixed label from the template.
import { fmtDateOnly, fmtDateTime } from "@/lib/format";

export const NOT_LINKED = "Party not linked";
export const TO_CONFIRM = "to confirm";

export type S1Input = { party: string | null; prodOrders: string[]; core: string; drumNo: string; lengthM: number | null; passedAt: Date };
export type S2Input = { party: string | null; core: string; drumNo: string; lengthM: number | null; unloadDate: Date; status: string; statusLabel: string; curingStart: Date | null };

/** Section 2 order (guide §5): FAILED, AWAITING_TEST, IN_CURING, MADE. TEST_OVERDUE is awaiting test too, so it sits with it. */
export const S2_ORDER = ["FAILED", "TEST_OVERDUE", "AWAITING_TEST", "IN_CURING", "MADE"] as const;

/** Length in km to 1 decimal, or the fixed label when the length is not known. */
export const km = (m: number | null) => (m ? (m / 1000).toFixed(1) : TO_CONFIRM);
/** Total km: sum the metres first, then round (guide §4). */
const totalKm = (ms: (number | null)[]) => (ms.reduce<number>((s, m) => s + (m ?? 0), 0) / 1000).toFixed(1);
/** "28-Nov 12:00" */
const dayTime = (d: Date) => fmtDateTime(d);
/** "28-Nov" for a date-only column. */
const day = (d: Date) => fmtDateOnly(d).slice(0, 6);

export function cardModel(s1In: S1Input[], s2In: S2Input[], now: Date, rev: number) {
  const s1 = [...s1In]
    .sort((a, b) => a.passedAt.getTime() - b.passedAt.getTime())
    .map((r, i) => ({
      i: i + 1,
      party: r.party || NOT_LINKED,
      order: r.prodOrders.join(", "),
      core: r.core,
      drum: r.drumNo,
      km: km(r.lengthM),
      passed: dayTime(r.passedAt),
      wait: String(Math.floor((now.getTime() - r.passedAt.getTime()) / 3_600_000)),
    }));
  const rank = (s: string) => (S2_ORDER as readonly string[]).indexOf(s);
  const s2 = [...s2In]
    .sort((a, b) => rank(a.status) - rank(b.status) || a.unloadDate.getTime() - b.unloadDate.getTime())
    .map((r, i) => ({
      i: i + 1,
      party: r.party || NOT_LINKED,
      core: r.core,
      drum: r.drumNo,
      km: km(r.lengthM),
      made: day(r.unloadDate),
      status: r.statusLabel,
      start: r.curingStart ? dayTime(r.curingStart) : "–",
    }));
  const s1Km = totalKm(s1In.map((r) => r.lengthM));
  return {
    cardDate: fmtDateOnly(istDate(now)),
    rev,
    generatedAt: `${fmtDateOnly(istDate(now))} ${fmtDateTime(now).slice(7)}`,
    lorry: `Lorry to place today: ${s1.length ? "YES" : "NONE"} · ${s1.length} drums · ${s1Km} core km`,
    lorryFlag: s1.length ? "YES" : "NONE",
    s1,
    s1Drums: s1.length,
    s1Km,
    s1M: s1In.reduce((s, r) => s + (r.lengthM ?? 0), 0),
    s2,
    s2Drums: s2.length,
    s2Km: totalKm(s2In.map((r) => r.lengthM)),
    s2M: s2In.reduce((s, r) => s + (r.lengthM ?? 0), 0),
  };
}
export type CardModel = ReturnType<typeof cardModel>;

/** The IST calendar day of an instant, as the UTC-midnight Date that @db.Date columns hold. */
export function istDate(d: Date) {
  return new Date(`${new Date(d.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10)}T00:00:00Z`);
}

/** "KGP_HT_Core_Transfer_Card_02-Dec-26-R1.pdf" (guide §9.3: version = card date, R = rev). */
export const cardFileName = (m: Pick<CardModel, "cardDate" | "rev">) => `KGP_HT_Core_Transfer_Card_${m.cardDate}-R${m.rev}.pdf`;

/** Mail subject and body (guide §9.8–9.9): fixed template, values only. */
export function cardMail(m: CardModel) {
  return {
    subject: `KGP HT Core Transfer Card – VERSION ${m.cardDate} / Rev ${m.rev}`,
    text: [`Transfer today: ${m.s1Drums} drums · ${m.s1Km} core km`, `Lorry to place today: ${m.lorryFlag}`, `Next to transfer: ${m.s2Drums} drums · ${m.s2Km} core km`, "Deepak Goel"].join("\n"),
  };
}
