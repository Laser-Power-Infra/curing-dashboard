// KGP HT Core Transfer Card – daily build (MD guide v1, 30-Nov-2026 §9): query → fill → PDF → save → mail.
// Code only, no AI. Source: this app's database only. Recipients, run time and scope are rows in `settings` (card.*).
import { prisma } from "@/lib/prisma";
import { drumScope } from "@/lib/scope";
import { pick } from "@/lib/i18n/core";
import { sizeTag } from "@/lib/format";
import { STATUS } from "@/components/ui";
import { cardFileName, cardMail, cardModel, istDate, S2_ORDER, type CardModel } from "@/lib/transfer-card";
import { readyToSend, lengthOf } from "@/services/ready-to-send";
import { renderCardPdf } from "@/services/transfer-card-pdf";
import { sendMail } from "@/services/mail";
import type { JobResult } from "@/services/jobs";
import type { Prisma } from "@/generated/prisma/client";

export type CardSettings = { runAt: string; line: string; itemContains: string; to: string[]; cc: string[] };
const DEFAULTS: CardSettings = { runAt: "08:00", line: "Sioplas 4", itemContains: "CORE INSULATED", to: [], cc: [] };

export async function cardSettings(): Promise<CardSettings> {
  const rows = await prisma.setting.findMany({ where: { key: { startsWith: "card." } } });
  const v = Object.fromEntries(rows.map((r) => [r.key.slice(5), r.value])) as Partial<CardSettings>;
  const list = (x: unknown) => (Array.isArray(x) ? x.map(String).filter(Boolean) : []);
  return { runAt: String(v.runAt ?? DEFAULTS.runAt), line: String(v.line ?? DEFAULTS.line), itemContains: String(v.itemContains ?? DEFAULTS.itemContains), to: list(v.to), cc: list(v.cc) };
}

/** Line + item filter (guide §3). Data error and Missing drums never qualify: section 1 is by test result, section 2 by status. */
const scopeOf = (c: CardSettings): Prisma.DrumWhereInput => ({ line: { name: c.line }, coreItem: { contains: c.itemContains, mode: "insensitive" } });

/** The card's rows from the database, filled into the template's cells. */
export async function buildModel(c: CardSettings, now: Date, rev: number): Promise<CardModel> {
  const [ready, next] = await Promise.all([
    readyToSend(scopeOf(c)),
    prisma.drum.findMany({
      where: { ...drumScope(), AND: [scopeOf(c)], status: { in: [...S2_ORDER] } },
      include: { curingLogs: { orderBy: { curingStartAt: "desc" }, take: 1, select: { curingStartAt: true } } },
    }),
  ]);
  return cardModel(
    ready.map((r) => ({ party: r.drum?.party ?? null, prodOrders: r.drum?.prodOrders ?? [], core: sizeTag(r.drum?.coreItem), drumNo: r.drum?.drumNo ?? r.coreDrumNo, lengthM: r.lengthM || null, passedAt: r.passedAt })),
    next.map((d) => ({
      party: d.party,
      core: sizeTag(d.coreItem),
      drumNo: d.drumNo,
      lengthM: lengthOf({ lengthM: null, drum: d }) || null,
      unloadDate: d.unloadDate,
      status: d.status,
      statusLabel: pick(STATUS[d.status]?.label ?? d.status, "en"),
      curingStart: d.curingLogs[0]?.curingStartAt ?? null,
    })),
    now,
    rev,
  );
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
    await sendMail({ to: c.cc, subject: `KGP HT Core Transfer Card not generated · ${error}`, text: error });
    throw e;
  }

  const card = await prisma.transferCard.create({
    data: { cardDate, rev, pdf: new Uint8Array(pdf), s1Drums: model.s1Drums, s1M: model.s1M, s2Drums: model.s2Drums, s2M: model.s2M, generatedBy: by },
  });
  // Sent every day, "Nil today" days included (guide §9.11).
  const mail = await sendMail({ to: c.to, cc: c.cc, ...cardMail(model), attachments: [{ filename: cardFileName(model), content: pdf }] });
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
