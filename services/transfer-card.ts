// KGP HT Core Transfer Card – daily build: ERP stock at Kharagpur + the app's own curing data → fill → PDF → save → mail. Code only, no AI.
// Sources (since 09-Dec-2026): what stands at Kharagpur is the ERP stock of the Sioplas 4 WIP godown, by drum – the hourly SFG job
// stores the latest (services/sfg-sync.ts, settings row feed.kgpStock; Vercel cannot reach the factory API itself). The Curing Log
// gives each drum's number, length, Sent mark, Hot Set result and curing times; party and order come from the dashboard's drum of
// the same ERP voucher, else from the item's one open Kharagpur production order in ERP (stored with the stock). No Grid table is read.
// Nothing is read from or written to a sheet here. Recipients and run time are rows in `settings` (card.*).
import { prisma } from "@/lib/prisma";
import { parseDateOnly } from "@/lib/format";
import { pick } from "@/lib/i18n/core";
import { STATUS } from "@/components/ui";
import { cardFileName, cardMail, cardModel, cardNote, istDate, type CardInput, type CardModel } from "@/lib/transfer-card";
import { KGP_STOCK_KEY, type KgpOrder, type KgpStockRow } from "@/services/sfg-sync";
import { renderCardPdf } from "@/services/transfer-card-pdf";
import { sendMail } from "@/services/mail";
import type { JobResult } from "@/services/jobs";

export type CardSettings = { runAt: string; to: string[]; cc: string[] };

export async function cardSettings(): Promise<CardSettings> {
  const rows = await prisma.setting.findMany({ where: { key: { startsWith: "card." } } });
  const v = Object.fromEntries(rows.map((r) => [r.key.slice(5), r.value])) as Partial<CardSettings>;
  const list = (x: unknown) => (Array.isArray(x) ? x.map(String).filter(Boolean) : []);
  return { runAt: String(v.runAt ?? "08:41"), to: list(v.to), cc: list(v.cc) };
}

/** The latest ERP stock rows (HT core only) joined to what the app knows. `stock` may be given (a preview); else the stored one is read. null = none stored yet. */
export async function cardInput(given?: { at: string; rows: KgpStockRow[]; orders?: KgpOrder[] }): Promise<CardInput | null> {
  const snap = given ?? ((await prisma.setting.findUnique({ where: { key: KGP_STOCK_KEY } }))?.value as { at?: string; rows?: KgpStockRow[]; orders?: KgpOrder[] } | undefined);
  if (!snap?.at || !Array.isArray(snap.rows)) return null;
  const rows = snap.rows.filter((r) => r.itemName.toUpperCase().includes("CORE INSULATED"));

  // The ERP receipt of a stock drum (same item, drum no and day) is its voucher, and a dashboard drum's Grid entry ID.
  const receipts = await prisma.sfgProduction.findMany({ where: { godownCode: "G0399", itemCode: { in: rows.map((r) => r.itemCode) }, batchNo: { in: rows.map((r) => r.batchNo) } }, select: { vrNo: true, itemCode: true, batchNo: true, vrDate: true } });
  const voucher = (r: KgpStockRow) => receipts.find((x) => x.itemCode === r.itemCode && x.batchNo === r.batchNo && x.vrDate.toISOString().slice(0, 10) === r.prodDate)?.vrNo ?? null;
  const known = new Map((await prisma.drum.findMany({ where: { gridEntryId: { in: receipts.map((x) => x.vrNo) } }, select: { gridEntryId: true, party: true, prodOrders: true, drumSize: true } })).map((d) => [d.gridEntryId, d]));
  // One core item can belong to several orders: the order is printed only when one open Kharagpur order is left. Never a guess.
  const only = (code: string) => {
    const o = (snap.orders ?? []).filter((x) => x.itemCode === code);
    return o.length === 1 ? o[0] : undefined;
  };
  const stock = rows.map((r) => {
    const gridEntryId = voucher(r);
    const d = gridEntryId ? known.get(gridEntryId) : undefined;
    if (!d?.party) return { itemCode: r.itemCode, itemName: r.itemName, drumNo: r.batchNo, km: r.km, madeOn: parseDateOnly(r.prodDate), gridEntryId, party: only(r.itemCode)?.party ?? "", prodOrder: only(r.itemCode)?.order ?? "", drumSize: d?.drumSize ?? "" };
    return { itemCode: r.itemCode, itemName: r.itemName, drumNo: r.batchNo, km: r.km, madeOn: parseDateOnly(r.prodDate), gridEntryId, party: d?.party ?? "", prodOrder: d?.prodOrders.join(", ") ?? "", drumSize: d?.drumSize ?? "" };
  });

  // Curing rows from two days before the oldest stock drum: the card matches them to the drums by drum no and time.
  const oldest = Math.min(Date.now(), ...stock.map((d) => d.madeOn?.getTime() ?? Date.now()));
  const logs = await prisma.curingLog.findMany({
    where: { curingStartAt: { gte: new Date(oldest - 2 * 86_400_000) } },
    select: { lotNo: true, coreDrumNo: true, lengthM: true, curingStartAt: true, curingEndAt: true, sentDate: true, testResult: true, lotStatus: true, testDueAt: true, createdAt: true, hotSetTests: { where: { result: "PASS" }, orderBy: { testedAt: "desc" }, take: 1, select: { testedAt: true } } },
  });
  const curing = logs.map((l) => {
    const status = l.lotStatus ?? "IN_CURING";
    return {
      lotNo: l.lotNo,
      drumNo: l.coreDrumNo,
      km: l.lengthM == null ? null : Number(l.lengthM) / 1000,
      start: l.curingStartAt,
      end: l.curingEndAt,
      sent: !!l.sentDate || status === "SENT",
      passedAt: l.testResult === "PASS" ? (l.hotSetTests[0]?.testedAt ?? l.curingEndAt ?? l.createdAt) : null,
      status,
      statusLabel: pick(STATUS[status]?.label ?? status, "en"),
      expectedReady: l.testDueAt,
    };
  });
  return { stock, curing, dataTime: new Date(snap.at) };
}

/** The card's rows as they stand at this moment. */
export async function buildModel(now: Date, rev: number): Promise<CardModel> {
  const input = await cardInput();
  if (!input) throw new Error("ERP stock at Kharagpur has not been received yet (hourly SFG job)");
  return cardModel(input, now, rev);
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
  // Before the first stock feed the scheduler waits quietly: a failed build would mail the MD on every 10-minute check.
  if (auto && !(await prisma.setting.findUnique({ where: { key: KGP_STOCK_KEY }, select: { key: true } }))) return { card: null, skipped: "ERP stock at Kharagpur not received yet" };
  const rev = (today[0]?.rev ?? 0) + 1;

  let model: CardModel;
  let pdf: Buffer;
  try {
    model = await buildModel(now, rev);
    pdf = await renderCardPdf(model);
  } catch (e) {
    const error = (e instanceof Error ? e.message : String(e)).slice(0, 500);
    await sendMail({ to: c.cc, subject: `KGP HT Core Transfer Card not generated · ${error}`, text: error });
    throw e;
  }

  const card = await prisma.transferCard.create({
    data: { cardDate, rev, pdf: new Uint8Array(pdf), s1Drums: model.s1Drums, s1M: model.s1M, s2Drums: model.s2Drums, s2M: model.s2M, generatedBy: by },
  });
  // Sent every day, "Nil today" days included (guide §9.11).
  const mail = await sendMail({ to: c.to, cc: c.cc, ...cardMail(model), attachments: [{ filename: cardFileName(model), content: pdf }] });
  await prisma.transferCard.update({ where: { id: card.id }, data: { mailStatus: mail.status, mailError: mail.error } });
  // Data problems and FREE STOCK lines go to the MD alone (card.cc), never on the plant card.
  const note = cardNote(model);
  if (note) await sendMail({ to: c.cc, ...note });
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
