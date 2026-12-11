// KGP HT Core Transfer Card – daily build: read the plant's sheets → fill → PDF → save → mail. Code only, no AI.
// Sources (MD guide v2, changed 08-Dec-2026, approved by MD – do not change a source without the MD's OK):
//   S1 Curing Sheet › Curing Log, S2 Curing Sheet › Hot Set Test, S3 HT Cable Core Stock – Daily › Today (prod order → party).
// The app's own drum table and its Sent mark are not used: "sent" = Sent Date filled in the Curing Log.
// Recipients, run time, cut-off date and product pattern are rows in `settings` (card.*).
import { prisma } from "@/lib/prisma";
import { istDayStart, parseDateOnly } from "@/lib/format";
import { cardFileName, cardMail, cardModel, hotSetRows, istDate, logRows, type CardModel } from "@/lib/transfer-card";
import { readTab } from "@/services/google-sheets";
import { toRecords } from "@/services/sheet-import";
import { renderCardPdf } from "@/services/transfer-card-pdf";
import { sendMail } from "@/services/mail";
import type { JobResult } from "@/services/jobs";

const CURING_SHEET = process.env.CURING_SHEET_ID ?? "1GgRE8r_r75vQt4ZZlFMlPCDkkVf1DJZrlfosT0Mc_bI";
const CORE_STOCK_SHEET = process.env.CORE_STOCK_SHEET_ID ?? "1KoWKT2_C6NWN7YB7wWmvezAbPQ1Sb82OCfHwxqsHvx0";

/** `hold`: the card is mailed to the MD alone (card.cc), not to the plant, until the MD approves it (his mail of 10-Dec-2026). On unless the settings row card.hold is false. */
export type CardSettings = { runAt: string; cutoffDate: string; productPattern: string; to: string[]; cc: string[]; hold: boolean };
// HT core only ("1C X …", "3C X …"): covered conductor is out.
const DEFAULTS: CardSettings = { runAt: "08:41", cutoffDate: "2026-11-01", productPattern: "^\\s*[13]\\s*C\\s*X", to: [], cc: [], hold: true };

export async function cardSettings(): Promise<CardSettings> {
  const rows = await prisma.setting.findMany({ where: { key: { startsWith: "card." } } });
  const v = Object.fromEntries(rows.map((r) => [r.key.slice(5), r.value])) as Partial<CardSettings>;
  const list = (x: unknown) => (Array.isArray(x) ? x.map(String).filter(Boolean) : []);
  return { runAt: String(v.runAt ?? DEFAULTS.runAt), cutoffDate: String(v.cutoffDate ?? DEFAULTS.cutoffDate), productPattern: String(v.productPattern ?? DEFAULTS.productPattern), to: list(v.to), cc: list(v.cc), hold: v.hold !== false };
}

/** Prod order → party from the Today tab: rows from row 10 while column B is filled (A = MC no, B = prod order, D = party). */
async function parties(): Promise<Map<string, string>> {
  const rows = (await readTab(CORE_STOCK_SHEET, "Today")).slice(9);
  const end = rows.findIndex((r) => !(r[1] ?? "").trim());
  return new Map((end < 0 ? rows : rows.slice(0, end)).map((r) => [r[1].trim(), (r[3] ?? "").trim()]));
}

/** The card's rows, read from the sheets at this moment and filled into the template's cells. */
/** `given` = prod order → party, for scripts/preview-card.ts only; the card runs always read the sheet. */
export async function buildModel(c: CardSettings, now: Date, rev: number, given?: Map<string, string>): Promise<CardModel> {
  const cutoffDate = parseDateOnly(c.cutoffDate);
  if (!cutoffDate) throw new Error(`Setting card.cutoffDate "${c.cutoffDate}" is not a date (YYYY-MM-DD)`);
  const [log, hotSet] = await Promise.all([readTab(CURING_SHEET, "Curing Log"), readTab(CURING_SHEET, "Hot Set Test")]);
  const recs = toRecords(log, "Core Drum No");
  // The tabs are read by column heading. A renamed heading (or a wrong pattern) would otherwise mail a card that says "Nil" to the plant.
  const missing = ["Lot No", "Core Production Date", "Product", "Length (m)", "Curing Start Date", "Curing Start Time", "Test Due (auto)", "Sent Date", "Lot Status (auto)"].filter((h) => !log.some((r) => r.some((c) => c.trim() === h)));
  if (missing.length) throw new Error(`Curing Log column(s) not found: ${missing.join(", ")}`);
  if (!hotSet.some((r) => r.some((c) => c.trim() === "Result (auto)"))) throw new Error("Hot Set Test column not found: Result (auto)");
  const rows = logRows(recs);
  const pattern = new RegExp(c.productPattern, "i");
  if (!rows.some((r) => pattern.test(r.product))) throw new Error(`No Curing Log row matches setting card.productPattern "${c.productPattern}" – ${rows.length} rows read`);
  // The party sheet is read only when an order is filled in: until then every row is "Party not linked" anyway,
  // and a failed read must stop the card rather than print "Order not in HT core sheet" for a good order.
  return cardModel({ log: rows, hotSet: hotSetRows(toRecords(hotSet, "Lot No")), parties: given ?? (rows.some((r) => r.prodOrder) ? await parties() : new Map()), cutoffDate, productPattern: c.productPattern, dataTime: new Date() }, now, rev);
}

/** "HH:mm" IST of an instant. */
const istClock = (d: Date) => new Date(d.getTime() + 5.5 * 3_600_000).toISOString().slice(11, 16);

/**
 * Make, save and mail one card. `auto` = the scheduler: only once a day, at or after card.runAt.
 * A failed build mails only the MD (card.cc) and then throws, so the job run is recorded as failed.
 */
export async function generateCard({ by, auto }: { by: string; auto: boolean }) {
  const c = await cardSettings();
  const now = new Date();
  const cardDate = istDate(now);
  const today = await prisma.transferCard.findMany({ where: { cardDate }, select: { rev: true }, orderBy: { rev: "desc" } });
  if (auto && (today.length || istClock(now) < c.runAt)) return { card: null, skipped: today.length ? "Already made today" : `Runs at ${c.runAt} IST` };
  const rev = (today[0]?.rev ?? 0) + 1;

  let model: CardModel;
  let pdf: Buffer;
  try {
    model = await buildModel(c, now, rev);
    pdf = await renderCardPdf(model);
  } catch (e) {
    const error = (e instanceof Error ? e.message : String(e)).slice(0, 500);
    // The scheduler tries again every 10 minutes: the MD gets the error once a day, not on every try.
    const told = auto && (await prisma.jobRun.findFirst({ where: { job: "TRANSFER_CARD", status: "FAILED", startedAt: { gte: istDayStart(cardDate) } }, select: { id: true } }));
    if (!told) await sendMail({ to: c.cc, subject: `KGP HT Core Transfer Card not generated · ${error}`, text: error });
    throw e;
  }

  const card = await prisma.transferCard.create({
    data: { cardDate, rev, pdf: new Uint8Array(pdf), s1Drums: model.s1Drums, s1M: model.s1M, s2Drums: model.s2Drums, s2M: model.s2M, generatedBy: by },
  });
  // Sent every day, "Nil today" days included (guide §9.11).
  const m = cardMail(model);
  const mail = await sendMail({ ...(c.hold ? { to: c.cc, subject: `${m.subject} (preview – not sent to the plant)`, text: m.text } : { to: c.to, cc: c.cc, ...m }), attachments: [{ filename: cardFileName(model), content: pdf }] });
  await prisma.transferCard.update({ where: { id: card.id }, data: { mailStatus: mail.status, mailError: mail.error } });
  return { card: { ...card, mailStatus: mail.status, mailError: mail.error }, model, skipped: null };
}

/** The scheduler's job (/api/jobs/card): checks every run, makes the card once a day after card.runAt. */
export async function cardJob(): Promise<JobResult> {
  const r = await generateCard({ by: "job:card", auto: true });
  if (!r.card) return { rowsRead: 0, rowsChanged: 0, alerts: 0, details: { skipped: r.skipped } };
  return {
    rowsRead: r.card.s1Drums + r.card.s2Drums,
    rowsChanged: 1,
    alerts: 0,
    details: { rev: r.card.rev, s1Drums: r.card.s1Drums, s2Drums: r.card.s2Drums, mail: r.card.mailStatus, mailError: r.card.mailError },
  };
}
