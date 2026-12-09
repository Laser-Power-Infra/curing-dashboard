// "Ready to send": curing cycles that passed and are not sent or on a requisition yet (guide rules 5.6, 5.7).
// The /transfers table. Since 08-Dec-2026 (card guide v2) the KGP HT Core Transfer Card no longer uses this:
// it reads the plant's Curing Sheet (services/transfer-card.ts), so the two can differ.
import { prisma } from "@/lib/prisma";
import { logScope, notCovered } from "@/lib/scope";
import type { Prisma } from "@/generated/prisma/client";

const drum = { include: { line: true, product: { select: { code: true } }, curingLogs: { select: { cycleNo: true } } } } as const;

/** A drum's length, one field everywhere (card guide §10.1): the ERP / Drum Register length, else the curing row's. */
export const lengthOf = (r: { lengthM: unknown; drum: { lengthM: unknown } | null }) => Number(r.drum?.lengthM ?? r.lengthM ?? 0);

/** Oldest pass first. `drumWhere` narrows the drums further (the card's line + item scope). */
export async function readyToSend(drumWhere: Prisma.DrumWhereInput = {}) {
  const rows = await prisma.curingLog.findMany({
    where: { drum: { ...logScope().drum, AND: [drumWhere, notCovered] }, testResult: "PASS", sentDate: null, requisitionId: null },
    include: { drum, hotSetTests: { where: { result: "PASS" }, orderBy: { testedAt: "desc" }, take: 1 } },
  });
  return rows
    .filter((r) => !r.drum?.curingLogs.some((c) => c.cycleNo > r.cycleNo)) // latest cycle only
    .map((r) => ({ ...r, passedAt: r.hotSetTests[0]?.testedAt ?? r.curingEndAt ?? r.createdAt, lengthM: lengthOf(r) }))
    .sort((a, b) => a.passedAt.getTime() - b.passedAt.getTime());
}
