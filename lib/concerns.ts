// The six concern checks the MD wants answered for every drum (guidelines 28-Nov §2). Pure: no database.
// Cards, the drum detail and the failure analysis all read these, so they always agree.
import type { DrumStatus, RecipeStatus, TestResult } from "@/generated/prisma/enums";
import { fmtDuration, hoursBetween, istDay, istDayStart } from "@/lib/format";
import { checkEntry } from "@/services/sheet-import";
import { translate, type Msg } from "@/lib/i18n/core";

export type Level = "ok" | "warn" | "bad" | "na";
export type Concern = {
  n: 1 | 2 | 3 | 4 | 5 | 6;
  name: string;
  level: Level;
  /** One line in plain words, e.g. "Loaded 7 h 40 m after unload (limit 6 h)". */
  text: string;
  /** Short words for the "possible reasons" list; set only when the check is red or amber. */
  reason?: string;
  /** Translatable forms of text / reason (lib/i18n): render with say(t, c.textMsg, c.text). */
  textMsg?: Msg;
  reasonMsg?: Msg;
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

// English text of a Msg (the same text t() gives in English).
const en = translate("en");
const m = (tpl: string, params?: Msg["params"]): Msg => ({ tpl, params });

export function concerns(i: ConcernInput, now: Date, lim: ConcernLimits): Concern[] {
  const c = (n: Concern["n"], level: Level, text: Msg, reason?: Msg): Concern => {
    const r = reason ?? text;
    return { n, name: CONCERN_NAMES[n], level, text: en(text.tpl, text.params), textMsg: text, ...(level === "warn" || level === "bad" ? { reason: en(r.tpl, r.params), reasonMsg: r } : {}) };
  };
  const log = i.log;
  const out: Concern[] = [];
  const notInCuring = m("Not in curing yet");

  // 1. Delay before curing
  if (!i.unloadedAt) out.push(c(1, "na", m("Unload time not known")));
  else if (i.firstStartAt) {
    const h = fmtDuration(hoursBetween(i.unloadedAt, i.firstStartAt));
    out.push(
      hoursBetween(i.unloadedAt, i.firstStartAt) > lim.curingStartLimitHours
        ? c(1, "bad", m("Loaded {h} after unload (limit {limit} h)", { h, limit: lim.curingStartLimitHours }), m("Late loading ({h})", { h }))
        : c(1, "ok", m("Loaded {h} after unload", { h })),
    );
  } else {
    const h = hoursBetween(i.unloadedAt, now);
    out.push(c(1, h > lim.curingStartLimitHours ? "bad" : h > LOAD_SOON_H ? "warn" : "ok", m("Not in tank – {h} since unload", { h: fmtDuration(h) }), m("Not loaded yet")));
  }

  // 2. Tank temperature and reading gaps
  if (!log) out.push(c(2, "na", notInCuring));
  else if (log.tankNo == null) out.push(c(2, "na", m("No temperature log for this tank")));
  else {
    const s = tankStats(i.readings, log.curingStartAt, log.curingEndAt ?? now);
    const tLevel: Level = s.min == null ? "na" : s.min >= TEMP_OK_C ? "ok" : s.min >= TEMP_LOW_C ? "warn" : "bad";
    const gLevel: Level = s.gap > GAP_MAX_H ? "bad" : "ok";
    const p = { tank: log.tankNo, min: s.min == null ? "" : Math.round(s.min), gap: fmtDuration(s.gap) };
    const text = s.min == null ? m("Water Tank {tank} · No reading during curing · longest gap {gap}", p) : m("Water Tank {tank} · Min {min} °C · longest gap {gap}", p);
    const tBad = tLevel === "bad" || tLevel === "warn", gBad = gLevel === "bad";
    const why = tBad && gBad ? m("Tank {min} °C · Reading gap {gap}", p) : tBad ? m("Tank {min} °C", p) : gBad ? m("Reading gap {gap}", p) : undefined;
    out.push(c(2, s.min == null && gLevel === "bad" ? "bad" : worst(tLevel, gLevel), text, why));
  }

  // 3. Actual curing hours vs recipe
  if (!log) out.push(c(3, "na", notInCuring));
  else if (log.plannedCuringHrs == null) out.push(c(3, "na", log.curingEndAt ? m("Cured {got} – no recipe to compare", { got: fmtDuration(hoursBetween(log.curingStartAt, log.curingEndAt)) }) : m("No recipe hours")));
  else if (!log.curingEndAt) out.push(c(3, "ok", m("Running: {got} of {plan}", { got: fmtDuration(hoursBetween(log.curingStartAt, now)), plan: fmtDuration(log.plannedCuringHrs) })));
  else {
    const got = hoursBetween(log.curingStartAt, log.curingEndAt);
    const diff = got - log.plannedCuringHrs;
    const p = { got: fmtDuration(got), plan: fmtDuration(log.plannedCuringHrs), d: fmtDuration(Math.abs(diff)) };
    out.push(
      diff < -0.25 // 15 minutes short is still on time (MD spec 30-Nov §7.2)
        ? c(3, "bad", m("Cured {got} of {plan} recipe – under-cured by {d}", p), m("Under-cured {d}", p))
        : diff > 1
          ? c(3, "warn", m("Cured {got} of {plan} recipe – {d} extra", p), m("Over-cured {d}", p))
          : c(3, "ok", m("Cured {got} of {plan} recipe", p)),
    );
  }

  // 4. Recipe exists and is approved
  if (!log) out.push(c(4, "na", notInCuring));
  else if (!i.recipe) out.push(c(4, "bad", m("No recipe for this product + compound + curing type"), m("No recipe")));
  else if (i.recipe.status !== "APPROVED" || !i.recipe.inUse) out.push(c(4, "warn", m("Trial recipe – not approved yet"), m("Trial recipe")));
  else {
    const p = { id: i.recipe.id ?? "Recipe", type: i.recipe.curingType?.toLowerCase() ?? "" };
    out.push(c(4, "ok", i.recipe.curingType ? m("{id} approved for this product + compound + {type} curing", p) : m("{id} approved for this product + compound", p)));
  }

  // 5. Sent to Polypark before a Pass
  const sent = log?.sentDate ?? null;
  // Test and send dates carry no reliable time (test defaults to 12:00, send to 00:00): the same day is "check", not red (MD spec 30-Nov §7.1).
  if (sent && i.passAt && sent < i.passAt && istDay(sent).getTime() === istDay(i.passAt).getTime()) out.push(c(5, "warn", m("Sent the same day as the pass – check"), m("Same day – check")));
  else if (sent && (!i.passAt || sent < i.passAt)) out.push(c(5, "bad", m("Sent before test!"), m("Sent before test")));
  else if (sent) out.push(c(5, "ok", m("No – sent after Pass")));
  else out.push(c(5, i.status === "FAILED" ? "ok" : "na", m(i.status === "FAILED" ? "No – drum on hold (failed)" : "Not sent yet")));

  // 6. Test on time, and does the entry look right (the entered result is final; we only flag it)
  const t = i.test;
  const due = log?.testDueAt ?? null;
  if (!t) {
    const late = due ? hoursBetween(due, now) : null;
    out.push(late != null && late > lim.testOverdueGraceHours ? c(6, "bad", m("Test overdue {late}", { late: fmtDuration(late) }), m("Test late")) : c(6, "na", m("Not tested yet")));
  } else {
    const doubtful = checkEntry(t.result, t.hotSetPct, t.permanentSetPct);
    const late = due ? hoursBetween(due, t.testedAt) : null;
    const vals = [t.hotSetPct, t.permanentSetPct].every((v) => v != null) ? ` (${t.hotSetPct}% / ${t.permanentSetPct}%)` : "";
    const pass = t.result === "PASS";
    if (doubtful)
      out.push(c(6, "warn", m(pass ? "Pass entered, but{vals} above limits → Check entry (Suvajit)" : "Fail entered, but{vals} within limits → Check entry (Suvajit)", { vals }), m("Test entry to be confirmed")));
    else if (late != null && late > lim.testOverdueGraceHours)
      out.push(c(6, "warn", m(pass ? "Pass – tested {late} after due" : "Fail – tested {late} after due", { late: fmtDuration(late) }), m("Test late {late}", { late: fmtDuration(late) })));
    else out.push(c(6, pass ? "ok" : "bad", m(pass ? "Pass{vals}" : "Fail{vals}", { vals }), m("Fail")));
  }
  return out;
}

/** The red / amber checks as short "possible reasons" (the test result itself is the outcome, not a reason). */
export const possibleReasons = (list: Concern[]) => reasonChecks(list).map((x) => x.reason!);
/** The same checks, for pages that show them in the chosen language: say(t, c.reasonMsg, c.reason). */
export const reasonChecks = (list: Concern[]) => list.filter((x) => x.reason && x.reason !== "Fail" && x.n !== 5);
export const isCheckEntry = (list: Concern[]) => list.some((x) => x.n === 6 && x.reason === "Test entry to be confirmed");
