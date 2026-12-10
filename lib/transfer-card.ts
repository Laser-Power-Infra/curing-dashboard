// KGP HT Core Transfer Card – which drums go on the card and what each cell says.
// Pure: no database, no sheet, no AI.
// What is at Kharagpur = the ERP stock of the Sioplas 4 WIP godown, by drum (since 09-Dec-2026: the Drum Register
// stopped on 28-Nov-2026, so a card read from it was empty while 31 core km stood at Kharagpur).
// A drum is its ERP stock line (item + drum no + production date); the drum number alone is only a label, because
// process drum numbers are used again.
// The ERP stock says which drums stand at Kharagpur and how many km in all; the drum's Curing Log row gives the number,
// length, dates and status printed on its line, as on the MD's own card of 09-Dec-2026. ERP stock with no unsent
// drum in the Curing Log is one "to be confirmed by Kuntal" line per item.
import { fmtDateOnly, fmtDateTime, istDayStart, sizeTag } from "@/lib/format";

export const TO_CONFIRM = "to confirm";
/** An item is on the card only when more than this many core km of it are still at Kharagpur (old scheduler rule). */
export const MIN_KM = 0.2;
const DAY = 86_400_000;

/** One drum in ERP stock at Kharagpur. Party and order: the dashboard's drum of the same ERP voucher, else the item's one open Kharagpur order, else "". */
export type StockDrum = { itemCode: string; itemName: string; drumNo: string; km: number; madeOn: Date | null; gridEntryId: string | null; party: string; prodOrder: string; drumSize: string };
/** One Curing Log row (one curing cycle of a drum). `passedAt` is set when the cycle's Hot Set result is Pass. `km` is the Curing Log length. */
export type CuringRow = { lotNo: string | null; drumNo: string; km: number | null; start: Date; end: Date | null; sent: boolean; passedAt: Date | null; status: string; statusLabel: string; expectedReady: Date | null };
export type CardInput = {
  stock: StockDrum[];
  curing: CuringRow[];
  /** When the ERP stock was received: the footer's "Data time". */
  dataTime: Date;
};

/** "907TOP" and "907" are one process drum: the Curing Log is written without TOP / BOT. */
const drumKey = (s: string) => s.trim().toUpperCase().replace(/\s*-?\s*(TOP|BOT|BOTTOM)$/, "");

const ORANGE = new Set(["FAILED", "TEST_OVERDUE"]);
/** Cured and waiting for the hot set test. */
const CURED = new Set(["AWAITING_TEST", "TEST_OVERDUE"]);

/** km to 1 decimal, round half up (5.05 → 5.1; toFixed alone gives 5.0). */
export const km = (n: number) => (Math.round(n * 10 + 1e-6) / 10).toFixed(1);
const sum = (rows: StockDrum[]) => rows.reduce((s, r) => s + r.km, 0);
/** "1 drum", "2 drums". */
export const drums = (n: number) => `${n} drum${n === 1 ? "" : "s"}`;
const time = (d: Date | null | undefined) => d?.getTime() ?? 0;
const isFree = (d: StockDrum) => d.party.trim().toUpperCase() === "FREE STOCK";
/** A drum named for a person: the number is a label; the item, production date and length say which drum. */
const name = (d: StockDrum) => `drum ${d.drumNo} (${d.gridEntryId ? `Grid ID ${d.gridEntryId}, ` : ""}${sizeTag(d.itemName) || d.itemName}, made ${d.madeOn ? fmtDateOnly(d.madeOn) : "?"}, ${km(d.km)} km${d.party ? `, ${d.party}` : ""})`;

export function cardModel(input: CardInput, now: Date, rev: number) {
  const today = istDate(now);
  const notes: string[] = [];

  // The curing rows of a stock drum: same drum no, started on or after the drum was made. One day of slack
  // for an ERP receipt dated the day after the drum came off. Latest cycle first.
  // shortcut: no upper bound – a drum number made again while the older drum is still in stock would share its rows; bound by the next production date if that happens.
  const cycles = new Map(
    input.stock.map((d) => [d, input.curing.filter((c) => drumKey(c.drumNo) === drumKey(d.drumNo) && c.start.getTime() >= (d.madeOn ? istDayStart(d.madeOn).getTime() - DAY : 0)).sort((a, b) => time(b.start) - time(a.start) || (b.lotNo ?? "").localeCompare(a.lotNo ?? ""))] as const),
  );
  const last = (d: StockDrum) => cycles.get(d)![0] as CuringRow | undefined;

  // Old scheduler rule: an item with 0.2 core km or less at Kharagpur is not worth a line.
  const itemKm = (item: string) => sum(input.stock.filter((d) => d.itemName === item));
  const enough = input.stock.filter((d) => itemKm(d.itemName) > MIN_KM);
  // Marked Sent in the app: off the card, whatever ERP still shows.
  const sent = enough.filter((d) => cycles.get(d)!.some((c) => c.sent));
  const live = enough.filter((d) => !sent.includes(d));
  // FREE STOCK is not on the plant card.
  const rows = live.filter((d) => !isFree(d));

  const common = (d: StockDrum) => ({ party: d.party || TO_CONFIRM, order: d.prodOrder.replace(/\s*,\s*/g, ", ") || TO_CONFIRM, core: sizeTag(d.itemName) || d.itemName, drum: last(d)?.drumNo ?? d.drumNo, size: d.drumSize.replace(/^PROCESS DRUM\s*/i, "") || "–", km: km(last(d)?.km ?? d.km) });
  // Section 1 = Hot Set passed (latest cycle), oldest pass first; section 2 = the rest, first cured first, drums still in curing last.
  const s1Rows = rows.filter((d) => last(d)?.passedAt).sort((a, b) => time(last(a)!.passedAt) - time(last(b)!.passedAt));
  const endOf = (d: StockDrum) => last(d)?.end?.getTime() ?? Infinity;
  const s2Rows = rows.filter((d) => !last(d)?.passedAt).sort((a, b) => (endOf(a) === endOf(b) ? time(last(a)?.start ?? a.madeOn) - time(last(b)?.start ?? b.madeOn) : endOf(a) - endOf(b)));
  // ERP stock whose drum the Curing Log shows as sent: the km is at Kharagpur but no drum is found. One line per item, for Kuntal.
  const lost = [...new Set(sent.map((d) => d.itemCode))].map((code) => ({ code, of: sent.filter((d) => d.itemCode === code) }));
  const waitH = (d: StockDrum) => Math.floor((now.getTime() - time(last(d)!.passedAt)) / 3_600_000);

  // Data problems, for the MD only.
  for (const d of s1Rows) if (waitH(d) > 24) notes.push(`Passed ${waitH(d)} h ago and not sent: ${name(d)}.`);
  if (sent.length) notes.push(`Marked Sent in the app, but still in ERP stock at Kharagpur (on the card as "to be confirmed by Kuntal"): ${sent.map(name).join("; ")}.`);
  for (const no of new Set(live.map((d) => drumKey(d.drumNo)))) {
    const same = live.filter((d) => drumKey(d.drumNo) === no);
    if (same.length > 1) notes.push(`Drum number ${no} is on ${same.length} drums in ERP stock at Kharagpur: ${same.map(name).join("; ")}.`);
  }
  const noParty = rows.filter((d) => !d.party);
  if (noParty.length) notes.push(`Party and production order not known (no dashboard drum, and the item has no single open Kharagpur order in ERP): ${noParty.map(name).join("; ")}.`);
  const ageH = Math.floor((now.getTime() - input.dataTime.getTime()) / 3_600_000);
  if (ageH >= 3) notes.push(`The ERP stock on this card is ${ageH} h old: the hourly feed from the factory did not arrive.`);

  const s1Km = sum(s1Rows);
  // Section 2 total = ERP stock, "to be confirmed" lines included.
  const s2Km = sum(s2Rows) + sum(sent);
  const stamp = (d: Date) => `${fmtDateOnly(istDate(d))} ${fmtDateTime(d).slice(7)}`;
  return {
    cardDate: fmtDateOnly(today),
    rev,
    generatedAt: stamp(now),
    dataTime: stamp(input.dataTime),
    lorry: s1Rows.length ? `Lorry to place today: YES · ${drums(s1Rows.length)} · ${km(s1Km)} core km` : `Lorry to place today: NONE${s2Km > 0 ? ` · ${km(s2Km)} core km is at Kharagpur, but no drum has passed the hot set test yet` : ""}`,
    lorryFlag: s1Rows.length ? "YES" : "NO",
    s1: s1Rows.map((d, i) => ({ i: i + 1, ...common(d), passed: fmtDateTime(last(d)!.passedAt), wait: String(waitH(d)) })),
    s1Drums: s1Rows.length,
    s1Km: km(s1Km),
    s1M: Math.round(s1Km * 1000),
    s2: [
      ...s2Rows.map((d, i) => {
        const c = last(d);
        // Made on = the day curing started (the Curing Log's date); the ERP production date only when the drum is not in curing yet.
        const made = c ? fmtDateTime(c.start).slice(0, 6) : d.madeOn ? fmtDateOnly(d.madeOn).slice(0, 6) : "–";
        const status = !c ? "Made" : c.status === "IN_CURING" ? `In curing since ${fmtDateTime(c.start)} · then hot set test` : CURED.has(c.status) && c.end ? `Cured ${fmtDateTime(c.end)} · hot set test pending` : c.statusLabel;
        return { i: i + 1, ...common(d), made, status, orange: ORANGE.has(c?.status ?? ""), start: fmtDateTime(c?.start), ready: fmtDateTime(c?.expectedReady) };
      }),
      ...lost.map((l, i) => ({ i: s2Rows.length + i + 1, party: `Order to be confirmed (item ${l.code})`, order: TO_CONFIRM, core: sizeTag(l.of[0].itemName) || l.of[0].itemName, drum: "to be confirmed by Kuntal", size: "–", km: km(sum(l.of)), made: "–", status: `ERP shows ${sum(l.of).toFixed(2)} km at Kharagpur; no drum found`, orange: false, start: "–", ready: "–" })),
    ],
    s2Drums: s2Rows.length,
    s2Lines: lost.length,
    s2Km: km(s2Km),
    s2M: Math.round(s2Km * 1000),
    toConfirm: noParty.length,
    notes,
    free: live.filter(isFree).map((d) => `${name(d)} · ${last(d)?.statusLabel ?? "Made"}`),
  };
}
export type CardModel = ReturnType<typeof cardModel>;

/** The IST calendar day of an instant, as the UTC-midnight Date that @db.Date columns hold. */
export function istDate(d: Date) {
  return new Date(`${new Date(d.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10)}T00:00:00Z`);
}

/** "KGP_HT_Core_Transfer_Card_V08Dec-R1.pdf". `cardDate` is "08-Dec-26". */
export const cardFileName = (m: Pick<CardModel, "cardDate" | "rev">) => `KGP_HT_Core_Transfer_Card_V${m.cardDate.slice(0, 6).replace("-", "")}-R${m.rev}.pdf`;

/** "6 drums + 1 line to be confirmed". */
export const s2Count = (m: Pick<CardModel, "s2Drums" | "s2Lines">) => `${drums(m.s2Drums)}${m.s2Lines ? ` + ${m.s2Lines} line${m.s2Lines === 1 ? "" : "s"} to be confirmed` : ""}`;

const version = (m: CardModel) => `VERSION ${m.cardDate} / Rev ${m.rev}`;

/** Mail to the plant: what to transfer, the lorry, what comes next, and each person's action. */
export function cardMail(m: CardModel) {
  return {
    subject: `KGP HT Core Transfer Card – ${version(m)}`,
    text: [
      `Transfer today: ${drums(m.s1Drums)} · ${m.s1Km} core km. Lorry to place today: ${m.lorryFlag}.`,
      `Next after curing: ${s2Count(m)} · ${m.s2Km} core km.`,
      `Nilanjana: ${m.s1Drums ? "place the lorry" : "no lorry today"}. Kuntal: curing and hot set of the section 2 drums${m.toConfirm ? `, and party and order of the ${drums(m.toConfirm)} marked "${TO_CONFIRM}"` : ""}${m.s2Lines ? ", and the drum and order of the stock with no drum found" : ""}. Mukesh and Devika: loading and ERP entry. Shambhu and Jayanta: priority.`,
      "Deepak Goel",
    ].join("\n"),
  };
}

/** Data problems and FREE STOCK lines: a separate mail to the MD, never on the plant card. null when there is nothing to say. */
export function cardNote(m: CardModel) {
  if (!m.notes.length && !m.free.length) return null;
  return {
    subject: `KGP HT Core Transfer Card – note for Deepak – ${version(m)}`,
    text: [...(m.free.length ? ["FREE STOCK, not on the card:", ...m.free.map((l) => `- ${l}`)] : []), ...(m.notes.length ? ["Data to check:", ...m.notes.map((l) => `- ${l}`)] : [])].join("\n"),
  };
}
