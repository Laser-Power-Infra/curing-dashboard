// Database side of lib/concerns.ts (and the boiler tank log): what to load for a drum, and the tank readings for its curing window.
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import type { TankRow } from "@/lib/boiler-cover";
import { concerns, readingAt, tankNoOf, type ConcernLimits, type Reading } from "@/lib/concerns";

/** Include this on a drum query: every cycle, oldest first, with what the six checks need. */
export const CONCERN_INCLUDE = {
  line: { select: { name: true } },
  product: { select: { code: true, sizeSqMm: true, voltageKv: true } },
  curingLogs: {
    orderBy: [{ cycleNo: "asc" }, { curingStartAt: "asc" }],
    include: {
      curingUnit: { select: { name: true, type: true } },
      recipe: { select: { status: true, inUse: true, curingType: true, approvedCuringHrs: true, remarks: true } },
      hotSetTests: { orderBy: [{ testedAt: "asc" }, { createdAt: "asc" }] },
      requisition: { include: { _count: { select: { curingLogs: true } } } },
    },
  },
} satisfies Prisma.DrumInclude;
export type ConcernDrum = Prisma.DrumGetPayload<{ include: typeof CONCERN_INCLUDE }>;
export type ConcernLog = ConcernDrum["curingLogs"][number];

/** The sheet's Recipe ID leads an imported recipe's remarks ("R06 | note"); null for one made in the dashboard. */
export const recipeId = (remarks: string | null) => remarks?.split(" | ")[0].match(/^\S{1,12}$/)?.[0] ?? null;
export const tankName = (l: { curingUnit: { name: string } | null; chamberTankText: string | null }) => l.curingUnit?.name ?? l.chamberTankText ?? null;
export const tankOf = (l: Parameters<typeof tankName>[0]) => tankNoOf(tankName(l));
/** Water or steam: a water tank has a number; anything else named is steam / autoclave. */
export const mediumOf = (l: Parameters<typeof tankName>[0]) => (tankOf(l) != null ? "Water" : tankName(l) ? "Steam" : null);

/** Water tank readings (tank no → readings, oldest first) between two instants. */
export async function tankReadings(from: Date, to: Date): Promise<Map<number, Reading[]>> {
  const day = 86_400_000;
  const rows = await prisma.boilerTempLog.findMany({
    where: { date: { gte: new Date(from.getTime() - day), lte: new Date(to.getTime() + day) } },
    select: { date: true, time: true, tank1C: true, tank2C: true, tank3C: true },
  });
  const out = new Map<number, Reading[]>([[1, []], [2, []], [3, []]]);
  for (const r of rows) {
    const at = readingAt(r.date, r.time);
    if (!at) continue;
    ([1, 2, 3] as const).forEach((n) => {
      const v = r[`tank${n}C`];
      if (v != null) out.get(n)!.push({ at, c: Number(v) });
    });
  }
  out.forEach((list) => list.sort((a, b) => a.at.getTime() - b.at.getTime()));
  return out;
}

/** Boiler Temp Log rows as { at, tanks } for boiler coverage and gaps (lib/boiler-cover.ts). */
export async function tankRows(from: Date, to: Date): Promise<TankRow[]> {
  const day = 86_400_000;
  const rows = await prisma.boilerTempLog.findMany({
    where: { date: { gte: new Date(from.getTime() - day), lte: new Date(to.getTime() + day) } },
    select: { date: true, time: true, tank1C: true, tank2C: true, tank3C: true },
  });
  return rows.flatMap((r) => {
    const at = readingAt(r.date, r.time);
    if (!at) return [];
    const tanks: TankRow["tanks"] = {};
    if (r.tank1C != null) tanks[1] = Number(r.tank1C);
    if (r.tank2C != null) tanks[2] = Number(r.tank2C);
    if (r.tank3C != null) tanks[3] = Number(r.tank3C);
    return [{ at, tanks }];
  });
}

/** The curing window that covers all these drums' cycles, for one tankReadings() call. */
export function readingWindow(drums: ConcernDrum[], now: Date): [Date, Date] | null {
  const logs = drums.flatMap((d) => d.curingLogs);
  if (!logs.length) return null;
  return [new Date(Math.min(...logs.map((l) => l.curingStartAt.getTime()))), new Date(Math.max(...logs.map((l) => (l.curingEndAt ?? now).getTime())))];
}

export function drumConcerns(d: ConcernDrum, readings: Map<number, Reading[]>, now: Date, lim: ConcernLimits) {
  const first = d.curingLogs[0] ?? null;
  const log = d.curingLogs.at(-1) ?? null;
  const test = log?.hotSetTests.at(-1) ?? null;
  const pass = d.curingLogs.flatMap((l) => l.hotSetTests).find((t) => t.result === "PASS") ?? null;
  const tankNo = log ? tankOf(log) : null;
  return concerns(
    {
      status: d.status,
      unloadedAt: d.unloadedAt,
      firstStartAt: first?.curingStartAt ?? null,
      log: log && {
        curingStartAt: log.curingStartAt,
        curingEndAt: log.curingEndAt,
        plannedCuringHrs: log.plannedCuringHrs == null ? null : Number(log.plannedCuringHrs),
        testDueAt: log.testDueAt,
        sentDate: log.sentDate ?? (log.requisition?.dispatchedAt ?? null),
        tankNo,
      },
      recipe: log?.recipe ? { ...log.recipe, id: recipeId(log.recipe.remarks) } : null,
      readings: tankNo ? (readings.get(tankNo) ?? []) : [],
      test: test && { result: test.result, testedAt: test.testedAt, hotSetPct: test.hotSetPct == null ? null : Number(test.hotSetPct), permanentSetPct: test.permanentSetPct == null ? null : Number(test.permanentSetPct) },
      passAt: pass?.testedAt ?? null,
    },
    now,
    lim,
  );
}
