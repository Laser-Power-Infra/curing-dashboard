// KGP HT Core Transfer Card – which drums go on the card and what each cell says (fix spec of 09-Dec-2026).
// Pure: no database, no sheet, no AI. A drum is its Grid entry ID; the drum number is only a label, because
// process drum numbers are used again (633 is on five register rows).
import { fmtDateOnly, fmtDateTime, parseDateOnly, sizeTag } from "@/lib/format";
import { sheetDate, sheetNumber } from "@/services/sheet-import";

export const NOT_LINKED = "Party not linked";
export const TO_CONFIRM = "to confirm";
export const BY_KUNTAL = "Drum numbers to be confirmed by Kuntal";
/** An order is on the card only when more than this many core km are still at Kharagpur (old scheduler rule). */
export const MIN_KM = 0.2;

/** One Drum Register row of the card's line and item. Date-only values are UTC-midnight Dates. */
export type RegisterDrum = { gridEntryId: string; madeOn: Date | null; prodOrder: string; party: string; coreItem: string; drumNo: string; drumSize: string; lengthM: number | null; consumed: boolean };
/** What the app knows about one drum (by Grid entry ID): its Sent mark and its latest curing cycle. */
export type DrumState = { sent: boolean; passedAt: Date | null; status: string; statusLabel: string; curingStart: Date | null; expectedReady: Date | null };
/** ERP position of one core item at Kharagpur: PROD received in, and ILTI issued out of, the WIP godown (core km). */
export type ErpStock = { coreItem: string; prodKm: number; iltiKm: number };
export type CardInput = {
  register: RegisterDrum[];
  app: Map<string, DrumState>;
  /** null = no ERP feed: the register's Stock status alone decides. */
  erp: ErpStock[] | null;
  /** When the register was read: the footer's "Data time". */
  dataTime: Date;
};

/** Drum Register records (keyed by the sheet's header row) → the rows of one line whose item holds `item`. */
export const registerDrums = (recs: Record<string, string>[], line = "Sioplas 4", item = "CORE INSULATED"): RegisterDrum[] =>
  recs
    .filter((r) => r["Grid entry ID"] && r["Line"] === line && (r["Core / conductor"] ?? "").toUpperCase().includes(item))
    .map((r) => ({
      gridEntryId: r["Grid entry ID"],
      madeOn: parseDateOnly(sheetDate(r["Made on"] ?? "")),
      prodOrder: r["Prod Order"] ?? "",
      party: r["Party"] ?? "",
      coreItem: r["Core / conductor"],
      drumNo: r["Drum no"] ?? "",
      drumSize: r["Drum size"] ?? "",
      lengthM: sheetNumber(r["Length (m)"] ?? ""),
      consumed: (r["Stock status"] ?? "").toLowerCase() === "consumed",
    }));

/** Old scheduler rule: still at Kharagpur = made (the higher of ERP production and the Grid entries) − ERP transfer out. */
export const kharagpurKm = (erp: ErpStock, gridKm: number) => Math.max(erp.prodKm, gridKm) - erp.iltiKm;

/** Section 2 order: FAILED, TEST_OVERDUE, AWAITING_TEST, IN_CURING, then the rest (made, not in curing yet). */
const S2_ORDER = ["FAILED", "TEST_OVERDUE", "AWAITING_TEST", "IN_CURING"];
const ORANGE = new Set(S2_ORDER.slice(0, 2));
const rank = (s: string) => (S2_ORDER.includes(s) ? S2_ORDER.indexOf(s) : S2_ORDER.length);

/** Metres → km to 1 decimal, round half up (5,050 m → 5.1; toFixed alone gives 5.0). */
const kmOf = (m: number) => (Math.round(m / 100) / 10).toFixed(1);
export const km = (m: number | null) => (m == null ? TO_CONFIRM : kmOf(m));
const sum = (rows: RegisterDrum[]) => rows.reduce((s, r) => s + (r.lengthM ?? 0), 0);
/** "1 drum", "2 drums". */
export const drums = (n: number) => `${n} drum${n === 1 ? "" : "s"}`;
const time = (d: Date | null | undefined) => d?.getTime() ?? 0;
const isFree = (d: RegisterDrum) => d.party.trim().toUpperCase() === "FREE STOCK";
/** A drum named for a person: the number is a label, the Grid entry ID says which drum. */
const name = (d: RegisterDrum) => `drum ${d.drumNo} (Grid ID ${d.gridEntryId}, ${d.party || NOT_LINKED}, ${d.prodOrder || "no order"}, ${km(d.lengthM)} km)`;

export function cardModel(input: CardInput, now: Date, rev: number) {
  const today = istDate(now);
  const state = (d: RegisterDrum) => input.app.get(d.gridEntryId);
  // Rules 2 and 3: never a Consumed drum, never one marked Sent in the app.
  const live = input.register.filter((d) => !d.consumed && !state(d)?.sent);
  const notes: string[] = [];

  // Rules 4 and 5: the ERP stock check, per core item. ERP stock lines carry no production order, so the
  // item is the finest level both sides share; several orders of one item share its stock.
  let onCard = live;
  const unknown: { coreItem: string; m: number; like: RegisterDrum | undefined }[] = [];
  if (input.erp) {
    onCard = [];
    for (const coreItem of new Set([...input.erp.map((e) => e.coreItem), ...live.map((d) => d.coreItem)])) {
      const all = input.register.filter((d) => d.coreItem === coreItem).sort((a, b) => time(b.madeOn) - time(a.madeOn));
      const mine = all.filter((d) => live.includes(d));
      const erp = input.erp.find((e) => e.coreItem === coreItem);
      // An item the feed does not have: the register decides, as without a feed.
      if (!erp) {
        onCard.push(...mine);
        continue;
      }
      const atKgpM = kharagpurKm(erp, sum(all) / 1000) * 1000;
      if (atKgpM <= MIN_KM * 1000) {
        if (mine.length) notes.push(`ERP shows nothing at Kharagpur for ${coreItem}, but the register has ${drums(mine.length)} not Consumed: ${mine.map(name).join("; ")}.`);
        continue;
      }
      // Newest first, until the drums' length adds up to the quantity.
      let m = 0;
      const taken: RegisterDrum[] = [];
      for (const d of mine) {
        if (m >= atKgpM - 0.5) break; // half a metre: float noise in the km figures
        taken.push(d);
        m += d.lengthM ?? 0;
      }
      onCard.push(...taken);
      if (taken.length < mine.length) notes.push(`${coreItem}: ERP shows ${kmOf(atKgpM)} km at Kharagpur, the register has more drums not Consumed: ${mine.slice(taken.length).map(name).join("; ")}.`);
      if (atKgpM - m > MIN_KM * 1000) {
        unknown.push({ coreItem, m: atKgpM - m, like: all[0] });
        notes.push(`${coreItem}: ERP shows ${kmOf(atKgpM - m)} km at Kharagpur with no matching drum in the register.`);
      }
    }
  }

  // Rule 7: FREE STOCK is not on the plant card.
  const free = [...onCard.filter(isFree).map((d) => `${name(d)} · ${state(d)?.statusLabel ?? "Made"}`), ...unknown.filter((u) => u.like && isFree(u.like)).map((u) => `${u.coreItem} · ${kmOf(u.m)} km in ERP, drum numbers not in the register`)];
  const rows = onCard.filter((d) => !isFree(d));
  const toConfirm = unknown.filter((u) => !(u.like && isFree(u.like)));

  const common = (d: RegisterDrum) => ({ party: d.party || NOT_LINKED, order: d.prodOrder.replace(/\s*,\s*/g, ", ") || "–", core: sizeTag(d.coreItem) || d.coreItem, drum: d.drumNo, size: d.drumSize.replace(/^PROCESS DRUM\s*/i, "") || "–", km: km(d.lengthM) });
  // Rule 6: section 1 = Hot Set passed (latest cycle), oldest pass first; section 2 = the rest.
  const s1Rows = rows.filter((d) => state(d)?.passedAt).sort((a, b) => time(state(a)!.passedAt) - time(state(b)!.passedAt));
  const s2Rows = rows.filter((d) => !state(d)?.passedAt).sort((a, b) => rank(state(a)?.status ?? "") - rank(state(b)?.status ?? "") || time(a.madeOn) - time(b.madeOn));
  const waitH = (d: RegisterDrum) => Math.floor((now.getTime() - time(state(d)!.passedAt)) / 3_600_000);

  // Rule 10: data problems, for the MD only.
  for (const d of s1Rows) if (waitH(d) > 24) notes.push(`Passed ${waitH(d)} h ago and not sent: ${name(d)}.`);
  const sentInStock = input.register.filter((d) => !d.consumed && state(d)?.sent);
  if (sentInStock.length) notes.push(`Marked Sent in the app, but not Consumed in the register (left off the card): ${sentInStock.map(name).join("; ")}.`);
  for (const no of new Set(live.map((d) => d.drumNo))) {
    const same = live.filter((d) => d.drumNo === no);
    if (same.length > 1) notes.push(`Drum number ${no} is on ${same.length} drums that are not Consumed: Grid IDs ${same.map((d) => d.gridEntryId).join(", ")}.`);
  }

  const s1M = sum(s1Rows);
  const s2M = sum(s2Rows) + toConfirm.reduce((s, u) => s + u.m, 0);
  const stamp = (d: Date) => `${fmtDateOnly(istDate(d))} ${fmtDateTime(d).slice(7)}`;
  return {
    cardDate: fmtDateOnly(today),
    rev,
    generatedAt: stamp(now),
    dataTime: stamp(input.dataTime),
    erpChecked: !!input.erp,
    lorry: `Lorry to place today: ${s1Rows.length ? "YES" : "NONE"} · ${drums(s1Rows.length)} · ${kmOf(s1M)} core km`,
    lorryFlag: s1Rows.length ? "YES" : "NO",
    s1: s1Rows.map((d, i) => ({ i: i + 1, ...common(d), passed: fmtDateTime(state(d)!.passedAt), wait: String(waitH(d)) })),
    s1Drums: s1Rows.length,
    s1Km: kmOf(s1M),
    s1M,
    s2: [
      ...s2Rows.map((d) => {
        const s = state(d);
        return { ...common(d), made: d.madeOn ? fmtDateOnly(d.madeOn).slice(0, 6) : "–", status: s?.statusLabel ?? "Made", orange: ORANGE.has(s?.status ?? ""), start: fmtDateTime(s?.curingStart), ready: fmtDateTime(s?.expectedReady) };
      }),
      // Rule 5: ERP stock with no register drum. The party and order are those of the item's latest register drum; drums are not guessed.
      ...toConfirm.map((u) => ({ party: u.like?.party || TO_CONFIRM, order: u.like?.prodOrder || TO_CONFIRM, core: sizeTag(u.coreItem) || u.coreItem, drum: "–", size: "–", km: kmOf(u.m), made: "–", status: BY_KUNTAL, orange: true, start: "–", ready: "–" })),
    ].map((r, i) => ({ i: i + 1, ...r })),
    s2Drums: s2Rows.length,
    s2ToConfirm: toConfirm.length,
    s2Km: kmOf(s2M),
    s2M,
    notes,
    free,
  };
}
export type CardModel = ReturnType<typeof cardModel>;

/** The IST calendar day of an instant, as the UTC-midnight Date that @db.Date columns hold. */
export function istDate(d: Date) {
  return new Date(`${new Date(d.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10)}T00:00:00Z`);
}

/** "KGP_HT_Core_Transfer_Card_V08Dec-R1.pdf". `cardDate` is "08-Dec-26". */
export const cardFileName = (m: Pick<CardModel, "cardDate" | "rev">) => `KGP_HT_Core_Transfer_Card_V${m.cardDate.slice(0, 6).replace("-", "")}-R${m.rev}.pdf`;

const version = (m: CardModel) => `VERSION ${m.cardDate} / Rev ${m.rev}`;

/** Mail to the plant: what to transfer, the lorry, what comes next, and each person's action. */
export function cardMail(m: CardModel) {
  return {
    subject: `KGP HT Core Transfer Card – ${version(m)}`,
    text: [
      `Transfer today: ${drums(m.s1Drums)} · ${m.s1Km} core km. Lorry to place today: ${m.lorryFlag}.`,
      `Next after curing: ${drums(m.s2Drums)} · ${m.s2Km} core km.${m.s2ToConfirm ? ` ${BY_KUNTAL} for ${m.s2ToConfirm} of the lines.` : ""}`,
      `Nilanjana: ${m.s1Drums ? "place the lorry" : "no lorry today"}. Kuntal: curing and hot set of the section 2 drums. Mukesh and Devika: loading and ERP entry. Shambhu and Jayanta: priority.`,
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
