// KGP HT Core Transfer Card – what goes in each cell (MD guide v2, 08-Dec-2026, §4). Pure: no database, no sheet, no AI.
// Every cell is a value of the plant's Curing Sheet, a formula result, or a fixed label from the template.
import { fmtDateOnly, fmtDateTime, parseDateOnly, parseIstInput } from "@/lib/format";
import { sheetDate, sheetNumber, sheetTime } from "@/services/sheet-import";

export const NOT_LINKED = "Party not linked";
export const NOT_IN_SHEET = "Order not in HT core sheet";
export const TO_CONFIRM = "to confirm";

/** One Curing Log row (guide §3.1). Date-only values are UTC-midnight Dates, like @db.Date columns. */
export type LogRow = {
  sheetRow: number;
  lotNo: string;
  coreProdDate: Date | null;
  product: string;
  drumNo: string;
  lengthM: number | null;
  curingStart: Date | null;
  testDue: Date | null;
  sentDate: Date | null;
  lotStatus: string;
  prodOrder: string | null;
};
/** One Hot Set Test sample (guide §3.2). */
export type HotSetRow = { testDate: Date | null; lotNo: string; drumNo: string; result: string };
export type CardInput = {
  log: LogRow[];
  hotSet: HotSetRow[];
  /** Prod order → party, from HT Cable Core Stock – Daily (guide §3.3). */
  parties: Map<string, string>;
  cutoffDate: Date;
  productPattern: string;
  /** When the Curing Sheet was read: the footer's "Data time". */
  dataTime: Date;
};

type Rec = Record<string, string>;
const dateOf = (s: string | undefined) => parseDateOnly(sheetDate(s ?? ""));
/** Date + time, IST; either one missing or unreadable → null (guide §3.1). */
const at = (date: string | undefined, time: string | undefined) => {
  const d = sheetDate(date ?? "");
  const t = sheetTime(time ?? "");
  return d && t ? parseIstInput(`${d}T${t}`) : null;
};

/** Curing Log records (keyed by the sheet's header row) → rows. A row with no drum no is not a drum. */
export const logRows = (recs: Rec[]): LogRow[] =>
  recs
    .filter((r) => r["Core Drum No"])
    .map((r) => {
      const due = (r["Test Due (auto)"] ?? "").trim();
      return {
        sheetRow: Number(r._row),
        lotNo: r["Lot No"] ?? "",
        coreProdDate: dateOf(r["Core Production Date"]),
        product: r["Product"] ?? "",
        drumNo: r["Core Drum No"],
        lengthM: sheetNumber(r["Length (m)"] ?? ""),
        curingStart: at(r["Curing Start Date"], r["Curing Start Time"]),
        testDue: at(due, due.replace(/^\S+\s*/, "")), // "09-Dec-26 17:26"; "No recipe" → null
        sentDate: dateOf(r["Sent Date"]),
        lotStatus: r["Lot Status (auto)"] ?? "",
        prodOrder: r["Prod Order"] || null, // column AA; absent until it is added to the sheet
      };
    });

/** Hot Set Test records → samples. The date column (A) has a blank header, so it is the record's first key. */
export const hotSetRows = (recs: Rec[]): HotSetRow[] =>
  recs.map((r) => ({ testDate: dateOf(Object.values(r)[0]), lotNo: r["Lot No"] ?? "", drumNo: r["Core Drum No"] ?? "", result: r["Result (auto)"] ?? "" }));

const PASSED = "Passed – ready to send";
/** Section 2 statuses, in the card's order (guide §4.5). */
const S2_STATUS = ["Failed – hold / re-cure", "Test overdue", "Awaiting test", "In curing"];
const ORANGE = new Set(S2_STATUS.slice(0, 2));
const DUE_SHOWN = new Set(S2_STATUS.slice(1, 3));

/** Lot number = the leading digits of the lot ("327-1" → 327). */
const lotNumber = (lot: string) => Number(/^\d+/.exec(lot.trim())?.[0] ?? 0);
/** Metres → km to 1 decimal, round half up (5,050 m → 5.1; toFixed alone gives 5.0). */
const kmOf = (m: number) => (Math.round(m / 100) / 10).toFixed(1);
export const km = (m: number | null) => (m == null ? TO_CONFIRM : kmOf(m));
const sum = (rows: LogRow[]) => rows.reduce((s, r) => s + (r.lengthM ?? 0), 0);
/** "28-Nov" for a date-only value. */
const day = (d: Date) => fmtDateOnly(d).slice(0, 6);
/** "300 sq mm · 11 kV" from "3C X 300 SQMM 11KV (IS)"; the product as is when either part is missing. */
function core(product: string) {
  const sq = /(\d+)\s*SQ\s*MM/i.exec(product)?.[1];
  const kv = /(\d+)\s*KV/i.exec(product)?.[1];
  return sq && kv ? `${sq} sq mm · ${kv} kV` : product;
}
const oldestFirst = (a: Date | null, b: Date | null) => (a && b ? a.getTime() - b.getTime() : a ? -1 : b ? 1 : 0);

export function cardModel(input: CardInput, now: Date, rev: number) {
  const today = istDate(now);
  const pattern = new RegExp(input.productPattern, "i");
  // §4.1 rows in scope, then §4.2 one row per drum: the highest lot number, then the lower row in the sheet.
  const byDrum = new Map<string, LogRow>();
  for (const r of input.log) {
    if (!pattern.test(r.product) || !r.coreProdDate || r.coreProdDate < input.cutoffDate || r.sentDate) continue;
    if (r.lotStatus !== PASSED && !S2_STATUS.includes(r.lotStatus)) continue;
    const old = byDrum.get(r.drumNo);
    if (!old || lotNumber(r.lotNo) - lotNumber(old.lotNo) > 0 || (lotNumber(r.lotNo) === lotNumber(old.lotNo) && r.sheetRow > old.sheetRow)) byDrum.set(r.drumNo, r);
  }
  const rows = [...byDrum.values()];
  const party = (r: LogRow) => (!r.prodOrder ? NOT_LINKED : (input.parties.get(r.prodOrder) ?? NOT_IN_SHEET));
  const common = (r: LogRow) => ({ party: party(r), order: r.prodOrder ?? "–", core: core(r.product), drum: r.drumNo, lot: r.lotNo, km: km(r.lengthM) });

  // §4.4 Passed on = the latest Pass sample of this lot and drum.
  const passedOn = (r: LogRow) =>
    input.hotSet
      .filter((h) => h.lotNo === r.lotNo && h.drumNo === r.drumNo && h.result.trim().toLowerCase() === "pass" && h.testDate)
      .reduce<Date | null>((max, h) => (!max || h.testDate! > max ? h.testDate : max), null);
  const s1Rows = rows
    .filter((r) => r.lotStatus === PASSED)
    .map((r) => ({ r, passed: passedOn(r) }))
    .sort((a, b) => oldestFirst(a.passed, b.passed) || lotNumber(a.r.lotNo) - lotNumber(b.r.lotNo));
  const s2Rows = rows
    .filter((r) => S2_STATUS.includes(r.lotStatus))
    .sort((a, b) => S2_STATUS.indexOf(a.lotStatus) - S2_STATUS.indexOf(b.lotStatus) || oldestFirst(a.curingStart, b.curingStart) || lotNumber(a.lotNo) - lotNumber(b.lotNo));

  const s1M = sum(s1Rows.map((x) => x.r));
  const s2M = sum(s2Rows);
  const cardDate = fmtDateOnly(today);
  const stamp = (d: Date) => `${fmtDateOnly(istDate(d))} ${fmtDateTime(d).slice(7)}`;
  return {
    cardDate,
    rev,
    generatedAt: stamp(now),
    dataTime: stamp(input.dataTime),
    lorry: `Lorry to place today: ${s1Rows.length ? "YES" : "NONE"} · ${s1Rows.length} drums · ${kmOf(s1M)} core km`,
    lorryFlag: s1Rows.length ? "YES" : "NONE",
    s1: s1Rows.map(({ r, passed }, i) => ({
      i: i + 1,
      ...common(r),
      passed: passed ? day(passed) : TO_CONFIRM,
      wait: passed ? String(Math.round((today.getTime() - passed.getTime()) / 86_400_000)) : "–",
    })),
    s1Drums: s1Rows.length,
    s1Km: kmOf(s1M),
    s1M,
    s2: s2Rows.map((r, i) => ({
      i: i + 1,
      ...common(r),
      made: day(r.coreProdDate!),
      status: r.lotStatus,
      orange: ORANGE.has(r.lotStatus),
      start: r.curingStart ? fmtDateTime(r.curingStart) : "–",
      due: r.testDue && DUE_SHOWN.has(r.lotStatus) ? fmtDateTime(r.testDue) : "–",
    })),
    s2Drums: s2Rows.length,
    s2Km: kmOf(s2M),
    s2M,
  };
}
export type CardModel = ReturnType<typeof cardModel>;

/** The IST calendar day of an instant, as the UTC-midnight Date that @db.Date columns hold. */
export function istDate(d: Date) {
  return new Date(`${new Date(d.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10)}T00:00:00Z`);
}

/** "KGP_HT_Core_Transfer_Card_V08Dec-R1.pdf" (guide §4.9). `cardDate` is "08-Dec-26". */
export const cardFileName = (m: Pick<CardModel, "cardDate" | "rev">) => `KGP_HT_Core_Transfer_Card_V${m.cardDate.slice(0, 6).replace("-", "")}-R${m.rev}.pdf`;

/** Mail subject and body (guide v1 §9.8–9.9, unchanged in v2): fixed template, values only. */
export function cardMail(m: CardModel) {
  return {
    subject: `KGP HT Core Transfer Card – VERSION ${m.cardDate} / Rev ${m.rev}`,
    text: [`Transfer today: ${m.s1Drums} drums · ${m.s1Km} core km`, `Lorry to place today: ${m.lorryFlag}`, `Next to transfer: ${m.s2Drums} drums · ${m.s2Km} core km`, "Deepak Goel"].join("\n"),
  };
}
