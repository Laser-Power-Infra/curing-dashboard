import { describe, expect, test } from "vitest";
import { drumRules, tempSteps, tileStats, trend, type TowerCycle } from "./control-tower";

const T = (s: string) => new Date(`${s}+05:30`); // IST wall clock
const cyc = (o: Partial<TowerCycle>): TowerCycle => ({
  start: T("2026-11-20T10:00"),
  end: T("2026-11-21T18:00"), // 32 h
  tankNo: 2,
  recipeHrs: 32,
  recipeApproved: true,
  testDueAt: T("2026-11-23T18:00"),
  tests: [],
  sentAt: null,
  ...o,
});
const levels = (rs: { level: string }[]) => rs.map((x) => x.level);
const every = (from: string, hours: number, n: number, c: number) =>
  Array.from({ length: n }, (_, i) => ({ at: new Date(T(from).getTime() + i * hours * 3_600_000), c }));

describe("drumRules", () => {
  const now = T("2026-11-30T16:00");
  const good = new Map([[2, every("2026-11-20T09:00", 2, 20, 92)]]);

  test("a clean drum is green on every rule it can judge", () => {
    const d = { unloadedAt: T("2026-11-20T05:00"), cycles: [cyc({ tests: [{ at: T("2026-11-24T12:00"), pass: true }], sentAt: T("2026-11-25T00:00") })] };
    // rule 8 grey: the drum never failed
    expect(levels(drumRules(d, good, now))).toEqual(["green", "green", "green", "green", "green", "green", "green", "grey", "green"]);
  });

  test("limits from the spec table", () => {
    const now2 = now;
    const low = new Map([[2, [{ at: T("2026-11-20T09:30"), c: 90 }, { at: T("2026-11-20T14:00"), c: 86 }]]]);
    const d = {
      unloadedAt: T("2026-11-20T03:00"), // 7 h → amber
      cycles: [
        cyc({
          end: T("2026-11-22T00:00"), // 38 h = recipe + 6 h → amber
          tests: [{ at: T("2026-11-22T12:00"), pass: false }, { at: T("2026-11-24T12:00"), pass: true }], // 1 day early, failed first
          sentAt: T("2026-11-24T00:00"), // the same day as the pass
        }),
      ],
    };
    const rs = drumRules(d, low, now2);
    expect(rs.map((x) => x.level)).toEqual(["amber", "amber", "red", "amber", "green", "amber", "amber", "red", "red"]);
    expect(rs[5].text).toBe("1 day early");
    expect(rs[7].text).toMatch(/Re-cure after 48 h/);
  });

  test("15 minutes short of the recipe is still green; sent before any pass is red; unknown unload is grey", () => {
    const d = { unloadedAt: null, cycles: [cyc({ end: T("2026-11-21T17:50"), tests: [{ at: T("2026-11-24T12:00"), pass: false }], sentAt: T("2026-11-24T00:00") })] };
    const rs = drumRules(d, good, now);
    expect(rs[0].level).toBe("grey");
    expect(rs[3].level).toBe("green");
    expect(rs[6].level).toBe("red");
  });

  test("a drum still in the tank: rule 4 waits, no tank log makes 2 and 3 grey", () => {
    const rs = drumRules({ unloadedAt: T("2026-11-30T06:00"), cycles: [cyc({ start: T("2026-11-30T09:00"), end: null, tankNo: null })] }, good, now);
    expect(levels(rs).slice(0, 4)).toEqual(["green", "grey", "grey", "grey"]);
  });
});

test("tiles leave grey out and colour the top border", () => {
  const rs = [..."ggggggggga"].map((c) => ({ level: c === "g" ? "green" : "amber", text: "", at: null }) as const);
  expect(tileStats([...rs, { level: "grey", text: "", at: null }])).toEqual({ total: 10, green: 90, amber: 10, red: 0, border: "green" });
  expect(tileStats([{ level: "red", text: "", at: null }, { level: "amber", text: "", at: null }]).border).toBe("red");
});

test("trend: one point per day that has drums", () => {
  const day = (s: string) => new Date(`${s}T00:00:00Z`);
  const days = [day("2026-11-20"), day("2026-11-21"), day("2026-11-22")];
  const rs = [
    { level: "green", text: "", at: T("2026-11-20T10:00") },
    { level: "red", text: "", at: T("2026-11-20T23:00") },
    { level: "green", text: "", at: T("2026-11-22T01:00") },
  ] as const;
  expect(trend([...rs], days)).toEqual([{ day: 0, pct: 50 }, { day: 2, pct: 100 }]);
});

test("temperature bar: a reading holds 2 h at most, then hatched until the next one", () => {
  const steps = tempSteps([{ at: T("2026-11-20T09:00"), c: 92 }, { at: T("2026-11-20T15:00"), c: 84 }], T("2026-11-20T10:00"), T("2026-11-20T16:00"));
  expect(steps.map((s) => `${s.kind} ${s.from.toISOString().slice(11, 16)}-${s.to.toISOString().slice(11, 16)}`)).toEqual([
    "navy 04:30-05:30", // 10:00–11:00 IST: the 09:00 reading's last hour
    "none 05:30-09:30", // 11:00–15:00 IST: no reading
    "red 09:30-10:30", // 15:00–16:00 IST: 84 °C
  ]);
});
