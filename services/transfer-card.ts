// KGP HT Core Transfer Card – daily build: read the Drum Register and the app's own curing data → fill → PDF → save → mail. Code only, no AI.
// Sources (fix spec of 09-Dec-2026): the Drum Register (which drums exist, their Stock status as it is now) and this
// app's database (Sent mark, Hot Set result, curing times), joined on the Grid entry ID. Read only: nothing is written to a sheet.
// The dashboard's copy of Stock status is not used: the drum sync only adds new drums and never refreshes it.
// Recipients and run time are rows in `settings` (card.*).
import { prisma } from "@/lib/prisma";
import { pick } from "@/lib/i18n/core";
import { STATUS } from "@/components/ui";
import { cardFileName, cardMail, cardModel, cardNote, istDate, registerDrums, type CardInput, type CardModel, type DrumState, type ErpStock } from "@/lib/transfer-card";
import { readTab } from "@/services/google-sheets";
import { toRecords } from "@/services/sheet-import";
import { renderCardPdf } from "@/services/transfer-card-pdf";
import { sendMail } from "@/services/mail";
import type { JobResult } from "@/services/jobs";

const DRUM_SHEET = process.env.DRUM_SHEET_ID ?? "19cdxIdqaviuiCjaACIQSiawALz8HiyX_5I4vVXrH1Mo";

export type CardSettings = { runAt: string; to: string[]; cc: string[] };

export async function cardSettings(): Promise<CardSettings> {
  const rows = await prisma.setting.findMany({ where: { key: { startsWith: "card." } } });
  const v = Object.fromEntries(rows.map((r) => [r.key.slice(5), r.value])) as Partial<CardSettings>;
  const list = (x: unknown) => (Array.isArray(x) ? x.map(String).filter(Boolean) : []);
  return { runAt: String(v.runAt ?? "08:41"), to: list(v.to), cc: list(v.cc) };
}

/**
 * STUB – ERP stock check at Kharagpur (old scheduler rule, lib/transfer-card.ts kharagpurKm): not connected yet.
 * null = the card falls back to the register rule (a drum is at Kharagpur until its Stock status is Consumed or it is marked Sent).
 * The rule needs, per production order (or at least per core item) of Sioplas 4: PROD km received in, and ILTI km issued out of,
 * the Kharagpur WIP godown (G0002 "WIP GODOWN" until mid-Nov-2026, G0399 "SIOPLAS-4 KGP WIP" since).
 * What the SFG API offers today (checked 09-Dec-2026) does not give that as it stands:
 *   - oracle_itx_recent has PROD and ILTI lines with the drum no (BATCHNO), but only the last 3 days, and ORDER_VRNO is blank on them;
 *   - STK_MOVEMENT_FY (oracle_817039f9) is the whole year per item, godown, day and nature, with no order and no drum; on it
 *     PROD received − ILTI issued overstates the stock (95 km against 31 km in the ERP stock report), because stock also leaves by PROD issue and M2M.
 * Two feeds that would work: (a) STOCK_REPORT (oracle_894e5742) rows of godown G0399 – item, BATCHNO, quantity: the stock itself, by drum;
 * (b) keep the G0399 ILTI lines of oracle_itx_recent, which the hourly /api/jobs/sfg call already receives and services/sfg-sync.ts drops.
 * Vercel cannot reach the SFG API, so either way the scheduler POSTs the rows and this function reads what was stored.
 */
export async function erpKharagpurStock(): Promise<ErpStock[] | null> {
  return null;
}

/** The register as it is at this moment, and what the app knows about each drum that is not Consumed. */
export async function cardInput(): Promise<Omit<CardInput, "erp">> {
  const tab = await readTab(DRUM_SHEET, "Drum Register");
  const dataTime = new Date();
  // The tab is read by column heading. A renamed "Stock status" would otherwise put every drum ever made on the card.
  const missing = ["Line", "Made on", "Prod Order", "Party", "Core / conductor", "Drum no", "Drum size", "Length (m)", "Stock status"].filter((h) => !tab.some((r) => r.some((c) => c.trim() === h)));
  if (missing.length) throw new Error(`Drum Register column(s) not found: ${missing.join(", ")}`);
  const register = registerDrums(toRecords(tab, "Grid entry ID"));
  if (!register.length) throw new Error(`No Sioplas 4 CORE INSULATED row in the Drum Register – ${tab.length} rows read`);

  const found = await prisma.drum.findMany({
    where: { gridEntryId: { in: register.filter((d) => !d.consumed).map((d) => d.gridEntryId) } },
    select: {
      gridEntryId: true,
      status: true,
      curingLogs: {
        orderBy: [{ cycleNo: "desc" }, { curingStartAt: "desc" }],
        select: { sentDate: true, testResult: true, curingStartAt: true, curingEndAt: true, testDueAt: true, createdAt: true, hotSetTests: { where: { result: "PASS" }, orderBy: { testedAt: "desc" }, take: 1, select: { testedAt: true } } },
      },
    },
  });
  const app = new Map<string, DrumState>(
    found.map((d) => {
      const last = d.curingLogs[0]; // latest cycle
      return [
        d.gridEntryId,
        {
          sent: d.status === "SENT" || d.curingLogs.some((c) => c.sentDate),
          passedAt: last?.testResult === "PASS" ? (last.hotSetTests[0]?.testedAt ?? last.curingEndAt ?? last.createdAt) : null,
          status: d.status,
          statusLabel: pick(STATUS[d.status]?.label ?? d.status, "en"),
          curingStart: last?.curingStartAt ?? null,
          expectedReady: last?.testDueAt ?? null,
        },
      ];
    }),
  );
  return { register, app, dataTime };
}

/** The card's rows as they stand at this moment. */
export async function buildModel(now: Date, rev: number): Promise<CardModel> {
  return cardModel({ ...(await cardInput()), erp: await erpKharagpurStock() }, now, rev);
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
