// Which boiler shifts have a reading, and the gaps between tank readings (30-Nov point 1). Pure, so it is tested.
// The plant logs the water tank temperatures in the Curing Sheet › Boiler Temp Log (several times a shift);
// a boiler's shift counts as read when one of the tanks it heats has a reading in that shift.
import { hoursBetween } from "@/lib/format";

export type TankRow = { at: Date; tanks: Partial<Record<1 | 2 | 3, number>> };

/** True when a tank log row inside [start, end) has a value for one of `tankNos` (any tank when the boiler has none linked). */
export function shiftCovered(rows: TankRow[], start: Date, end: Date, tankNos: number[]): boolean {
  return rows.some((r) => r.at >= start && r.at < end && Object.entries(r.tanks).some(([n, v]) => v != null && (!tankNos.length || tankNos.includes(Number(n)))));
}

/** Per tank: readings in [from, to], the longest gap (edges included) and when it started, and the last reading. */
export function tankGaps(rows: TankRow[], tank: 1 | 2 | 3, from: Date, to: Date) {
  const times = rows.filter((r) => r.tanks[tank] != null && r.at >= from && r.at <= to).map((r) => r.at).sort((a, b) => a.getTime() - b.getTime());
  const points = [from, ...times, to];
  let gap = 0;
  let gapFrom: Date | null = null;
  for (let i = 1; i < points.length; i++) {
    const h = hoursBetween(points[i - 1], points[i]);
    if (h > gap) [gap, gapFrom] = [h, points[i - 1]];
  }
  return { count: times.length, gap, gapFrom, last: times.at(-1) ?? null };
}
