import { expect, test } from "vitest";
import { shiftCovered, tankGaps, type TankRow } from "./boiler-cover";

const ist = (hhmm: string, day = "2026-11-22") => new Date(`${day}T${hhmm}:00+05:30`);
const rows: TankRow[] = [
  { at: ist("07:00"), tanks: { 1: 92, 2: 90 } },
  { at: ist("23:00"), tanks: { 3: 88 } },
];

test("a shift is read when a tank the boiler heats has a reading in it", () => {
  expect(shiftCovered(rows, ist("06:00"), ist("14:00"), [1])).toBe(true);
  expect(shiftCovered(rows, ist("06:00"), ist("14:00"), [3])).toBe(false);
  expect(shiftCovered(rows, ist("14:00"), ist("22:00"), [])).toBe(false);
  expect(shiftCovered(rows, ist("22:00"), ist("06:00", "2026-11-23"), [])).toBe(true); // no tanks linked: any tank
});

test("tank gaps include the edges of the window", () => {
  const g = tankGaps(rows, 1, ist("00:00"), ist("00:00", "2026-11-23"));
  expect(g).toMatchObject({ count: 1, gap: 17, last: ist("07:00") });
  expect(g.gapFrom).toEqual(ist("07:00"));
  expect(tankGaps(rows, 2, ist("08:00"), ist("10:00")).count).toBe(0);
});
