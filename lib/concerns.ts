// The six concern checks the MD wants answered for every drum (guidelines 28-Nov §2). Pure: no database.
// Cards, the drum timeline, the drum detail and the failure analysis all read these, so they always agree.
import type { DrumStatus, RecipeStatus, TestResult } from "@/generated/prisma/enums";
import { fmtDuration, hoursBetween, istDayStart } from "@/lib/format";
import { checkEntry } from "@/services/sheet-import";

export type Level = "ok" | "warn" | "bad" | "na";
export type Concern = {
  n: 1 | 2 | 3 | 4 | 5 | 6;
  name: string;
  level: Level;
  /** One line in plain words, e.g. "Loaded 7 h 40 m after unload (limit 6 h)". */
  text: string;
  /** Short words for the "possible reasons" list; set only when the check is red or amber. */
  reason?: string;
};

export const CONCERN_NAMES = {
  1: "Deri / Delay before curing",
  2: "Tank taapmaan / Tank temperature",
  3: "Curing ghante / Curing hours",
  4: "Recipe",
  5: "Test se pehle bheja? / Sent before test?",
  6: "Test entry",
} as const;

/** Tank limits (§2 concern 2). */
export const TEMP_OK_C = 90;
export const TEMP_LOW_C = 85;
export const GAP_MAX_H = 8;
/** Concern 1 turns amber this many hours after unload while the drum is still not in a tank. */
export const LOAD_SOON_H = 4;

export type Reading = { at: Date; c: number };
export type ConcernInput = {
  status: DrumStatus;
  unloadedAt: Date | null;
  /** Start of the drum's first curing cycle (the 6-hour rule is on the first load). */
  firstStartAt: Date | null;
  /** Latest curing cycle. */
  log: {
    curingStartAt: Date;
    curingEndAt: Date | null;
    plannedCuringHrs: number | null;
    testDueAt: Date | null;
    sentDate: Date | null;
    /** Water tank number when the drum is in a water tank; null for steam / autoclave / unknown. */
    tankNo: number | null;
  } | null;
  /** `id` = the Recipe Master's ID (e.g. "R06"), `curingType` = e.g. "Water". */
  recipe: { status: RecipeStatus; inUse: boolean; id?: string | null; curingType?: string | null } | null;
  /** Readings of this drum's tank between curing start and end (or now). */
  readings: Reading[];
  /** Latest test of the latest cycle. */
  test: { result: TestResult; testedAt: Date; hotSetPct: number | null; permanentSetPct: number | null } | null;
  /** First Pass of any cycle. */
  passAt: Date | null;
};
export type ConcernLimits = { curingStartLimitHours: number; testOverdueGraceHours: number };

/** "Water Tank 2" → 2. */
export const tankNoOf = (name: string | null | undefined) => {
  const m = name?.match(/water\s*tank\s*(\d)/i);
  return m ? Number(m[1]) : null;
};

/** A Boiler Temp Log row (IST day + "HH:mm") as an instant, or null when the time is missing. */
export function readingAt(date: Date, time: string | null): Date | null {
  const [h, m] = (time ?? "").split(":").map(Number);
  return Number.isFinite(h) && Number.isFinite(m) ? new Date(istDayStart(date).getTime() + (h * 60 + m) * 60_000) : null;
}

/** Min / average temperature and the longest gap without a reading in the window (edges count as gaps). */
export function tankStats(readings: Reading[], from: Date, to: Date) {
  const inside = readings.filter((r) => r.at >= from && r.at <= to).sort((a, b) => a.at.getTime() - b.at.getTime());
  const points = [from, ...inside.map((r) => r.at), to];
  let gap = 0;
  for (let i = 1; i < points.length; i++) gap = Math.max(gap, hoursBetween(points[i - 1], points[i]));
  const temps = inside.map((r) => r.c);
  return {
    inside,
    min: temps.length ? Math.min(...temps) : null,
    avg: temps.length ? temps.reduce((s, t) => s + t, 0) / temps.length : null,
    gap,
  };
}

const worst = (a: Level, b: Level): Level => (a === "bad" || b === "bad" ? "bad" : a === "warn" || b === "warn" ? "warn" : a === "na" && b === "na" ? "na" : "ok");

export function concerns(i: ConcernInput, now: Date, lim: ConcernLimits): Concern[] {
  const c = (n: Concern["n"], level: Level, text: string, reason?: string): Concern => ({ n, name: CONCERN_NAMES[n], level, text, ...(level === "warn" || level === "bad" ? { reason: reason ?? text } : {}) });
  const log = i.log;
  const out: Concern[] = [];

  // 1. Delay before curing
  if (!i.unloadedAt) out.push(c(1, "na", "Unload time not known"));
  else if (i.firstStartAt) {
    const h = hoursBetween(i.unloadedAt, i.firstStartAt);
    out.push(
      h > lim.curingStartLimitHours
        ? c(1, "bad", `Loaded ${fmtDuration(h)} after unload (limit ${lim.curingStartLimitHours} h)`, `Late loading (${fmtDuration(h)})`)
        : c(1, "ok", `Loaded ${fmtDuration(h)} after unload`),
    );
  } else {
    const h = hoursBetween(i.unloadedAt, now);
    const text = `Not in tank – ${fmtDuration(h)} since unload`;
    out.push(c(1, h > lim.curingStartLimitHours ? "bad" : h > LOAD_SOON_H ? "warn" : "ok", text, "Not loaded yet"));
  }

  // 2. Tank temperature and reading gaps
  if (!log) out.push(c(2, "na", "Not in curing yet"));
  else if (log.tankNo == null) out.push(c(2, "na", "No temperature log for this tank"));
  else {
    const s = tankStats(i.readings, log.curingStartAt, log.curingEndAt ?? now);
    const tLevel: Level = s.min == null ? "na" : s.min >= TEMP_OK_C ? "ok" : s.min >= TEMP_LOW_C ? "warn" : "bad";
    const gLevel: Level = s.gap > GAP_MAX_H ? "bad" : "ok";
    const parts = [s.min == null ? "No reading during curing" : `Min ${Math.round(s.min)} °C`, `longest gap ${fmtDuration(s.gap)}`];
    const why = [tLevel === "bad" || tLevel === "warn" ? `Tank ${Math.round(s.min!)} °C` : null, gLevel === "bad" ? `Reading gap ${fmtDuration(s.gap)}` : null].filter(Boolean).join(" · ");
    out.push(c(2, s.min == null && gLevel === "bad" ? "bad" : worst(tLevel, gLevel), `Water Tank ${log.tankNo} · ${parts.join(" · ")}`, why || undefined));
  }

  // 3. Actual curing hours vs recipe
  if (!log) out.push(c(3, "na", "Not in curing yet"));
  else if (log.plannedCuringHrs == null) out.push(c(3, "na", log.curingEndAt ? `Cured ${fmtDuration(hoursBetween(log.curingStartAt, log.curingEndAt))} – no recipe to compare` : "No recipe hours"));
  else if (!log.curingEndAt) out.push(c(3, "ok", `Running: ${fmtDuration(hoursBetween(log.curingStartAt, now))} of ${fmtDuration(log.plannedCuringHrs)}`));
  else {
    const got = hoursBetween(log.curingStartAt, log.curingEndAt);
    const diff = got - log.plannedCuringHrs;
    const text = `Cured ${fmtDuration(got)} of ${fmtDuration(log.plannedCuringHrs)} recipe`;
    out.push(
      diff < 0
        ? c(3, "bad", `${text} – under-cured by ${fmtDuration(-diff)}`, `Under-cured ${fmtDuration(-diff)}`)
        : diff > 1
          ? c(3, "warn", `${text} – ${fmtDuration(diff)} extra`, `Over-cured ${fmtDuration(diff)}`)
          : c(3, "ok", text),
    );
  }

  // 4. Recipe exists and is approved
  if (!log) out.push(c(4, "na", "Not in curing yet"));
  else if (!i.recipe) out.push(c(4, "bad", "No recipe for this product + compound + curing type", "No recipe"));
  else if (i.recipe.status !== "APPROVED" || !i.recipe.inUse) out.push(c(4, "warn", "Trial recipe – not approved yet", "Trial recipe"));
  else out.push(c(4, "ok", `${i.recipe.id ?? "Recipe"} approved for this product + compound${i.recipe.curingType ? ` + ${i.recipe.curingType.toLowerCase()} curing` : ""}`));

  // 5. Sent to Polypark before a Pass
  const sent = log?.sentDate ?? null;
  if (sent && (!i.passAt || sent < i.passAt)) out.push(c(5, "bad", "Sent before test!", "Sent before test"));
  else if (sent) out.push(c(5, "ok", "No – sent after Pass"));
  else out.push(c(5, i.status === "FAILED" ? "ok" : "na", i.status === "FAILED" ? "No – drum on hold (failed)" : "Not sent yet"));

  // 6. Test on time, and does the entry look right (the entered result is final; we only flag it)
  const t = i.test;
  const due = log?.testDueAt ?? null;
  if (!t) {
    const late = due ? hoursBetween(due, now) : null;
    out.push(late != null && late > lim.testOverdueGraceHours ? c(6, "bad", `Test overdue ${fmtDuration(late)}`, "Test late") : c(6, "na", "Not tested yet"));
  } else {
    const doubtful = checkEntry(t.result, t.hotSetPct, t.permanentSetPct);
    const late = due ? hoursBetween(due, t.testedAt) : null;
    const vals = [t.hotSetPct, t.permanentSetPct].every((v) => v != null) ? ` (${t.hotSetPct}% / ${t.permanentSetPct}%)` : "";
    if (doubtful)
      out.push(c(6, "warn", t.result === "FAIL" ? `Fail entered, but${vals} within limits → Check entry (Suvajit)` : `Pass entered, but${vals} above limits → Check entry (Suvajit)`, "Test entry to be confirmed"));
    else if (late != null && late > lim.testOverdueGraceHours) out.push(c(6, "warn", `${t.result === "PASS" ? "Pass" : "Fail"} – tested ${fmtDuration(late)} after due`, `Test late ${fmtDuration(late)}`));
    else out.push(c(6, t.result === "PASS" ? "ok" : "bad", `${t.result === "PASS" ? "Pass" : "Fail"}${vals}`, "Fail"));
  }
  return out;
}

/** The red / amber checks as short "possible reasons" (the test result itself is the outcome, not a reason). */
export const possibleReasons = (list: Concern[]) => list.filter((x) => x.reason && x.reason !== "Fail" && x.n !== 5).map((x) => x.reason!);
export const isCheckEntry = (list: Concern[]) => list.some((x) => x.n === 6 && x.reason === "Test entry to be confirmed");
