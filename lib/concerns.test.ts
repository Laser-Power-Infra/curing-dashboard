import { expect, test } from "vitest";
import { concerns, isCheckEntry, possibleReasons, readingAt, tankNoOf, tankStats, type ConcernInput } from "./concerns";

const S = { curingStartLimitHours: 6, testOverdueGraceHours: 2 };
const ist = (hhmm: string, day = "2026-11-20") => new Date(`${day}T${hhmm}:00+05:30`);
const base = (p: Partial<ConcernInput> = {}): ConcernInput => ({
  status: "FAILED",
  unloadedAt: ist("06:10"),
  firstStartAt: ist("13:55"),
  log: { curingStartAt: ist("13:55"), curingEndAt: ist("17:55", "2026-11-21"), plannedCuringHrs: 32, testDueAt: ist("20:00", "2026-11-21"), sentDate: null, tankNo: 1 },
  recipe: { status: "APPROVED", inUse: true },
  readings: [ist("14:00"), ist("22:00"), ist("07:00", "2026-11-21"), ist("16:00", "2026-11-21")].map((at, k) => ({ at, c: [86, 90, 92, 89][k] })),
  test: { result: "FAIL", testedAt: ist("21:00", "2026-11-21"), hotSetPct: 65.3, permanentSetPct: 9.5 },
  passAt: null,
  ...p,
});
const level = (x: ReturnType<typeof concerns>, n: number) => x.find((c) => c.n === n)!.level;

test("the worked example from the guidelines (drum A12)", () => {
  const x = concerns(base(), ist("12:00", "2026-11-22"), S);
  expect(x.map((c) => c.level)).toEqual(["bad", "bad", "bad", "ok", "ok", "warn"]);
  expect(x[0].text).toBe("Loaded 7 h 45 m after unload (limit 6 h)");
  expect(x[2].text).toBe("Cured 28 h 00 m of 32 h 00 m recipe – under-cured by 4 h 00 m");
  expect(x[5].text).toContain("Check entry");
  expect(isCheckEntry(x)).toBe(true);
  expect(possibleReasons(x)).toEqual(["Late loading (7 h 45 m)", "Tank 86 °C · Reading gap 9 h 00 m", "Under-cured 4 h 00 m", "Test entry to be confirmed"]);
});

test("delay: due soon after 4 h, late after 6 h while not in a tank", () => {
  const p = { firstStartAt: null, log: null, test: null, status: "MADE" as const };
  expect(level(concerns(base(p), ist("09:00"), S), 1)).toBe("ok");
  expect(level(concerns(base(p), ist("10:30"), S), 1)).toBe("warn");
  expect(level(concerns(base(p), ist("12:30"), S), 1)).toBe("bad");
  expect(level(concerns(base({ ...p, unloadedAt: null }), ist("12:30"), S), 1)).toBe("na");
});

test("curing hours: under, on recipe, more than recipe + 1 h", () => {
  const at = (end: string) => concerns(base({ log: { ...base().log!, plannedCuringHrs: 8, curingStartAt: ist("10:00"), curingEndAt: ist(end) } }), ist("23:00"), S);
  expect(level(at("17:00"), 3)).toBe("bad");
  expect(level(at("18:30"), 3)).toBe("ok");
  expect(level(at("19:30"), 3)).toBe("warn");
});

test("recipe: none, trial, approved", () => {
  expect(level(concerns(base({ recipe: null }), ist("23:00"), S), 4)).toBe("bad");
  expect(level(concerns(base({ recipe: { status: "DRAFT", inUse: true } }), ist("23:00"), S), 4)).toBe("warn");
});

test("sent before a Pass is critical", () => {
  const sent = { ...base().log!, sentDate: ist("10:00", "2026-11-22") };
  expect(level(concerns(base({ log: sent }), ist("23:00", "2026-11-22"), S), 5)).toBe("bad");
  expect(level(concerns(base({ log: sent, passAt: ist("09:00", "2026-11-22") }), ist("23:00", "2026-11-22"), S), 5)).toBe("ok");
});

test("test entry: Pass over the limit is doubtful; overdue with no test is red", () => {
  const pass = { result: "PASS" as const, testedAt: ist("21:00", "2026-11-21"), hotSetPct: 180, permanentSetPct: 5 };
  expect(level(concerns(base({ test: pass }), ist("23:00", "2026-11-21"), S), 6)).toBe("warn");
  expect(level(concerns(base({ test: null }), ist("23:30", "2026-11-21"), S), 6)).toBe("bad");
});

test("tank helpers", () => {
  expect(tankNoOf("Water Tank 3")).toBe(3);
  expect(tankNoOf("Steam chamber")).toBeNull();
  expect(readingAt(new Date("2026-11-20T00:00:00Z"), "14:30")).toEqual(ist("14:30"));
  expect(readingAt(new Date("2026-11-20T00:00:00Z"), null)).toBeNull();
  const s = tankStats([{ at: ist("12:00"), c: 91 }], ist("10:00"), ist("20:00"));
  expect(s).toMatchObject({ min: 91, gap: 8 });
});
