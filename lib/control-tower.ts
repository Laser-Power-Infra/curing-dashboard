// Curing Control Tower: the MD's 9 rules (Drum Timeline v2 spec, approved 30-Nov-2026, §4–§6). Pure: no database.
// One drum in, nine green / amber / red / grey results out; tiles, trends and the temperature bar are built from those.
import { fmtDuration, hoursBetween, istDay } from "@/lib/format";
import type { Reading } from "@/lib/concerns";
import { translate, type Msg } from "@/lib/i18n/core";

export type RuleLevel = "green" | "amber" | "red" | "grey";
export type RuleResult = { level: RuleLevel; text: string; /** event date for the trend line */ at: Date | null; /** translatable text (lib/i18n): say(t, r.msg, r.text) */ msg?: Msg; /** rule 8 only, for a drum whose first test failed */ recovery?: Recovery };
/**
 * Rule 8, "Fail drum recovery" (MD, 2-Dec-2026), for a drum whose first hot set test failed.
 * recure: green = re-cured or retested within 24 h of the fail, amber = later, red = not at all, grey = failed under 24 h ago.
 * pass (only once re-cured): green = latest result is Pass, red = failed again, grey = retest result not entered.
 */
export type Recovery = { /** null = the fail is known only from a "Retest" row, its date was not entered */ failAt: Date | null; recureAt: Date | null; recure: RuleLevel; pass: RuleLevel; /** latest result after the fail; null = none entered */ retest: boolean | null; sentAt: Date | null; /** sent to Poly Park without a re-cure or a passing retest */ sentWithout: boolean };

/** `retest`: the row is a retest whose first (failed) result is not on record: the sheet import keeps one row per lot and drum, the latest. */
export type TowerTest = { at: Date; pass: boolean; retest?: boolean };
export type TowerCycle = {
  start: Date;
  end: Date | null;
  /** Water tank 1–3; null for steam / unknown (no temperature log). */
  tankNo: number | null;
  recipeHrs: number | null;
  /** null = no recipe at all. */
  recipeApproved: boolean | null;
  testDueAt: Date | null;
  tests: TowerTest[];
  sentAt: Date | null;
};
export type TowerDrum = { unloadedAt: Date | null; cycles: TowerCycle[] };

export const RULES = [
  { n: 1, hi: "6 घंटे में टैंक", en: "Into tank ≤ 6 h" },
  { n: 2, hi: "टैंक ≥ 85°", en: "Tank ≥ 85 °C" },
  { n: 3, hi: "हर 2 घंटे reading", en: "Reading every 2 h" },
  { n: 4, hi: "सही curing समय", en: "Curing = recipe to +3 h" },
  { n: 5, hi: "Approved recipe", en: "Recipe approved" },
  { n: 6, hi: "48 घंटे बाद test", en: "Test after wait time" },
  { n: 7, hi: "पास के बाद भेजना", en: "Sent only after pass" },
  { n: 8, hi: "फेल ड्रम ठीक हुआ?", en: "Fail drum recovery" },
  { n: 9, hi: "पहला hot set पास", en: "First hot set pass" },
] as const;

const DAY = 86_400_000;
const en = translate("en");
/** `text` is an English template; `params` fill it (msg keeps both for the Hindi page). */
const r = (level: RuleLevel, text: string, at: Date | null, params?: Msg["params"]): RuleResult => ({ level, text: en(text, params), at, msg: { tpl: text, params } });
const dayDiff = (a: Date, b: Date) => Math.round((istDay(b).getTime() - istDay(a).getTime()) / DAY);
const sameIstDay = (a: Date, b: Date) => dayDiff(a, b) === 0;

/** The drum's own tank readings for a curing window: the last reading before the start, then every reading up to the end. */
export function windowReadings(list: Reading[], from: Date, to: Date): Reading[] {
  const before = list.filter((x) => x.at < from).at(-1);
  return [...(before ? [before] : []), ...list.filter((x) => x.at >= from && x.at <= to)];
}

/** Longest time without a reading in [from, to], counting the edges. */
export function longestGap(list: Reading[], from: Date, to: Date): number {
  const pts = [from, ...list.filter((x) => x.at > from && x.at < to).map((x) => x.at), to];
  let gap = 0;
  for (let i = 1; i < pts.length; i++) gap = Math.max(gap, hoursBetween(pts[i - 1], pts[i]));
  return gap;
}

/** The nine rules for one drum. Rules 1–5 judge the first curing cycle; tests and sending span all cycles. */
// shortcut: rules 2–5 look at the first cycle only; a re-cure cycle is judged by rules 8 and 9, revisit if the MD wants re-cures scored too.
export function drumRules(d: TowerDrum, readings: Map<number, Reading[]>, now: Date): RuleResult[] {
  const c1 = d.cycles[0] ?? null;
  const tests = d.cycles.flatMap((c) => c.tests).sort((a, b) => a.at.getTime() - b.at.getTime());
  const first = tests[0] ?? null;
  const sent = d.cycles.at(-1)?.sentAt ?? null;
  const start = c1?.start ?? null;
  const out: RuleResult[] = [];

  // 1. Unload → curing start
  if (!d.unloadedAt) out.push(r("grey", "Unload time not in ERP", start));
  else {
    const h = hoursBetween(d.unloadedAt, start ?? now);
    out.push(r(h <= 6 ? "green" : h <= 8 ? "amber" : "red", start ? "{h} unload → tank" : "{h} since unload, not in tank", start ?? now, { h: fmtDuration(h) }));
  }

  // 2 and 3. The drum's own tank during curing
  const tank = c1 && c1.tankNo != null ? (readings.get(c1.tankNo) ?? []) : null;
  if (!c1 || !tank) {
    out.push(r("grey", c1 ? "No tank temperature log (steam / unknown)" : "Not in curing yet", start));
    out.push(r("grey", c1 ? "No tank temperature log (steam / unknown)" : "Not in curing yet", start));
  } else {
    const to = c1.end ?? now;
    const w = windowReadings(tank, c1.start, to);
    const min = w.length ? Math.min(...w.map((x) => x.c)) : null;
    out.push(min == null ? r("grey", "No reading during curing", start) : r(min >= 88 ? "green" : min >= 85 ? "amber" : "red", "min {min} °C · Tank {tank}", start, { min: Math.round(min), tank: c1.tankNo! }));
    const gap = longestGap(tank, c1.start, to);
    out.push(r(gap <= 2.25 ? "green" : gap <= 3 ? "amber" : "red", "max {gap} gap", start, { gap: fmtDuration(gap) }));
  }

  // 4. Curing hours vs recipe: −15 min to +3 h
  if (!c1) out.push(r("grey", "Not in curing yet", null));
  else if (!c1.end) out.push(r("grey", "Still curing", start));
  else if (c1.recipeHrs == null) out.push(r("grey", "No recipe hours", start));
  else {
    const diff = hoursBetween(c1.start, c1.end) - c1.recipeHrs;
    out.push(r(diff >= -0.25 && diff <= 3 ? "green" : diff > 3 && diff <= 6 ? "amber" : "red", "{diff} vs {recipe} recipe", start, { diff: `${diff >= 0 ? "+" : ""}${fmtDuration(diff)}`, recipe: fmtDuration(c1.recipeHrs) }));
  }

  // 5. Approved recipe in use
  if (!c1) out.push(r("grey", "Not in curing yet", null));
  else out.push(c1.recipeApproved ? r("green", "Approved recipe in use", start) : r("red", c1.recipeApproved === null ? "No recipe" : "Recipe not approved / not in use", start));

  // 6. First test at or after test due (by day: test times are often not entered)
  const due = c1?.testDueAt ?? null;
  if (!first || !due) out.push(r("grey", first ? "No test due (no recipe)" : "Not tested yet", first?.at ?? null));
  else {
    const early = dayDiff(first.at, due);
    out.push(r(early <= 0 ? "green" : early === 1 ? "amber" : "red", early <= 0 ? "Tested after wait time" : early > 1 ? "{n} days early" : "{n} day early", first.at, { n: early }));
  }

  // 7. Sent only after a pass. Same day = amber: test and send dates carry no reliable time yet (spec §1).
  const pass = tests.find((t) => t.pass) ?? null;
  if (!sent) out.push(r("grey", "Not sent yet", null));
  else if (!pass || dayDiff(pass.at, sent) < 0) out.push(r("red", pass ? "Sent before the pass" : "Sent without a pass", sent));
  else if (sameIstDay(pass.at, sent)) out.push(r("amber", "Same day – check", sent));
  else out.push(r("green", "Sent after pass", sent));

  // 8. Fail drum recovery: was the drum that failed its first test re-cured or retested, and did it then pass?
  if (!first || (first.pass && !first.retest)) out.push(r("grey", "Did not fail", null));
  else if (first.retest) {
    // Only the retest is on record: the drum failed and was retested, but when it failed is not known, so the 24 h cannot be judged.
    const retest = tests.at(-1)!.pass;
    const sentWithout = !!sent && !retest;
    const res = sentWithout ? r("red", "Sent without recovery", first.at) : r(retest ? "green" : "red", retest ? "Retested · passed (fail date not entered)" : "Retested · failed again (fail date not entered)", first.at);
    out.push({ ...res, recovery: { failAt: null, recureAt: first.at, recure: "grey", pass: retest ? "green" : "red", retest, sentAt: sent, sentWithout } });
  } else {
    const recureAt = [...tests.filter((t) => t.at > first.at).map((t) => t.at), ...d.cycles.filter((c) => c.start > first.at).map((c) => c.start)].sort((a, b) => a.getTime() - b.getTime())[0] ?? null;
    const latest = tests.at(-1)!;
    const retest = latest.at > first.at ? latest.pass : null;
    const h = fmtDuration(hoursBetween(first.at, recureAt ?? now));
    const recure: RuleLevel = recureAt ? (hoursBetween(first.at, recureAt) <= 24 ? "green" : "amber") : hoursBetween(first.at, now) < 24 ? "grey" : "red";
    const pass: RuleLevel = !recureAt || retest == null ? "grey" : retest ? "green" : "red";
    const sentWithout = !!sent && retest !== true;
    const res = sentWithout
      ? r("red", "Sent without recovery", first.at)
      : !recureAt
        ? r(recure, recure === "grey" ? "Failed less than 24 h ago" : "Not re-cured – {h} since fail", first.at, { h })
        : // The square takes the worse of the two parts: failed again is red, else the colour of how fast it was re-cured.
          r(pass === "red" ? "red" : recure, retest == null ? "Re-cured after {h} · retest result not entered" : retest ? "Re-cured after {h} · passed" : "Re-cured after {h} · failed again", first.at, { h });
    out.push({ ...res, recovery: { failAt: first.at, recureAt, recure, pass, retest, sentAt: sent, sentWithout } });
  }

  // 9. First hot set pass
  out.push(!first ? r("grey", "Not tested yet", null) : first.pass ? r("green", "First test passed", first.at) : r("red", "First test failed", first.at));
  return out;
}

/** Tile numbers for one rule over many drums. Grey is left out of the percentages. */
export function tileStats(results: RuleResult[]) {
  const n = { green: 0, amber: 0, red: 0 };
  for (const x of results) if (x.level !== "grey") n[x.level]++;
  const total = n.green + n.amber + n.red;
  const pct = (k: keyof typeof n) => (total ? Math.round((n[k] / total) * 100) : 0);
  const g = pct("green");
  const a = pct("amber");
  const border: RuleLevel = !total ? "grey" : g >= 90 ? "green" : g + a >= 60 ? "amber" : "red";
  return { total, green: g, amber: a, red: total ? 100 - g - a : 0, border };
}

/** The two parts of the rule 8 tile: re-cured / failed, and passed / re-cured, each split by colour. */
export function recoveryStats(list: Recovery[]) {
  const count = (xs: RuleLevel[]) => ({ green: xs.filter((x) => x === "green").length, amber: xs.filter((x) => x === "amber").length, red: xs.filter((x) => x === "red").length, grey: xs.filter((x) => x === "grey").length });
  const recured = list.filter((x) => x.recureAt);
  return {
    failed: list.length,
    recured: recured.length,
    passed: recured.filter((x) => x.retest === true).length,
    sentWithout: list.filter((x) => x.sentWithout).length,
    recure: count(list.map((x) => x.recure)),
    pass: count(recured.map((x) => x.pass)),
  };
}

/** One point per day with drums: green % of the drums whose event date is that day. */
export function trend(results: RuleResult[], days: Date[]): { day: number; pct: number }[] {
  const out: { day: number; pct: number }[] = [];
  days.forEach((day, i) => {
    const on = results.filter((x) => x.level !== "grey" && x.at && istDay(x.at).getTime() === day.getTime());
    if (on.length) out.push({ day: i, pct: (on.filter((x) => x.level === "green").length / on.length) * 100 });
  });
  return out;
}

export type TempStep = { from: Date; to: Date; kind: "navy" | "amber" | "red" | "none" };

/** The curing bar coloured by the tank: each reading holds until the next one, at most 2 h; after that "none" (hatched). */
export function tempSteps(tank: Reading[] | null, from: Date, to: Date): TempStep[] {
  if (to <= from) return [];
  if (!tank) return [{ from, to, kind: "none" }];
  const w = windowReadings(tank, from, to);
  const out: TempStep[] = [];
  const push = (a: Date, b: Date, kind: TempStep["kind"]) => {
    if (b <= a) return;
    const last = out.at(-1);
    if (last && last.kind === kind && last.to.getTime() === a.getTime()) last.to = b;
    else out.push({ from: a, to: b, kind });
  };
  let t = from;
  for (let i = 0; i < w.length; i++) {
    const x = w[i];
    const stop = new Date(Math.min((w[i + 1]?.at ?? to).getTime(), to.getTime()));
    const holdEnd = new Date(Math.min(x.at.getTime() + 2 * 3_600_000, stop.getTime()));
    if (x.at > t) push(t, new Date(Math.min(x.at.getTime(), to.getTime())), "none");
    const s = x.at > t ? x.at : t;
    push(s, holdEnd, x.c >= 88 ? "navy" : x.c >= 85 ? "amber" : "red");
    push(holdEnd > s ? holdEnd : s, stop, "none");
    t = stop > t ? stop : t;
  }
  push(t, to, "none");
  return out;
}
