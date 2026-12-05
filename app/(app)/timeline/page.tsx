// Curing Control Tower (Drum Timeline v2, approved by the MD on 30-Nov-2026; spec in his mail of that day).
// Top to bottom: period chips · today's 5 action cards · 9 rule tiles with trend · one row per drum · legend.
// The rules themselves are in lib/control-tower.ts. A tile tap (?rule=n) keeps only the drums amber or red on that rule.
import Link from "next/link";
import type { Metadata } from "next";
import type { CSSProperties, ReactNode } from "react";
import { prisma } from "@/lib/prisma";
import { COVERED_CONDUCTOR, drumScope, logScope } from "@/lib/scope";
import { fmtDuration, hoursBetween, istDay, istDayStart, parseDateOnly, sizeTag } from "@/lib/format";
import { drumRules, recoveryStats, RULES, tempSteps, tileStats, trend, type RuleLevel, type RuleResult, type TowerDrum } from "@/lib/control-tower";
import { one, type SP } from "@/components/drums/shared";
import { CONCERN_INCLUDE, readingWindow, tankOf, tankReadings, type ConcernDrum } from "@/services/concern-data";
import { getLang, say, translate, type T } from "@/lib/i18n";

export const metadata: Metadata = { title: "Curing Control Tower" };

const DAY = 86_400_000;
// shortcut: at most this many drums drawn; pick fewer days if a period ever holds more.
const CAP = 300;
// The palette of the app skin (globals.css). "navy" is now the dark green: it must stay clearly darker than the status green.
const C = { navy: "#14371d", amber: "#c96a1a", red: "#ba1a1a", green: "#15803d", grey: "#8f9a8e", light: "#becabc", none: "#dce2db" };
const LEVEL_BG: Record<RuleLevel, string> = { green: C.green, amber: C.amber, red: C.red, grey: C.none };
const HATCH = `repeating-linear-gradient(-45deg, ${C.grey} 0 2px, ${C.none} 2px 6px)`;
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dayName = (day: Date) => `${day.getUTCDate()} ${MON[day.getUTCMonth()]}`;
/** "1-Dec 9:21 pm" */
function when(d: Date) {
  const t = new Date(d.getTime() + 5.5 * 3_600_000);
  const h = t.getUTCHours();
  return `${t.getUTCDate()}-${MON[t.getUTCMonth()]} ${h % 12 || 12}:${String(t.getUTCMinutes()).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}
const shortDay = (d: Date) => { const t = istDay(d); return `${t.getUTCDate()}-${MON[t.getUTCMonth()]}`; };

function tower(d: ConcernDrum): TowerDrum {
  return {
    unloadedAt: d.unloadedAt,
    cycles: d.curingLogs.map((l) => ({
      start: l.curingStartAt,
      end: l.curingEndAt,
      tankNo: tankOf(l),
      recipeHrs: l.plannedCuringHrs != null ? Number(l.plannedCuringHrs) : l.recipe?.approvedCuringHrs != null ? Number(l.recipe.approvedCuringHrs) : null,
      recipeApproved: l.recipe ? l.recipe.status === "APPROVED" && l.recipe.inUse : null,
      testDueAt: l.testDueAt,
      tests: l.hotSetTests.map((t) => ({ at: t.testedAt, pass: t.result === "PASS", retest: /retest/i.test(t.testType ?? "") })),
      sentAt: l.sentDate ?? l.requisition?.dispatchedAt ?? null,
    })),
  };
}

function badge(d: ConcernDrum): { label: string; bg: string } {
  const last = d.curingLogs.at(-1);
  const tests = d.curingLogs.flatMap((l) => l.hotSetTests);
  if (last && !last.curingEndAt) return { label: "In tank", bg: C.navy };
  const lastTest = tests.at(-1);
  if (lastTest) return lastTest.result === "PASS" ? { label: "Pass", bg: C.green } : { label: "Fail", bg: C.red };
  if (last) return { label: "Test due", bg: "#6f7a6e" };
  return { label: "Not in tank", bg: C.grey };
}

export default async function ControlTowerPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const lang = await getLang();
  const t = translate(lang);
  const now = new Date();
  const today = istDay(now);
  const custom = parseDateOnly(one(sp.from));
  const daysParam = [7, 15, 30].includes(Number(one(sp.days))) ? Number(one(sp.days)) : 15;
  const to = (custom && parseDateOnly(one(sp.to))) || today;
  const from = custom ?? new Date(to.getTime() - (daysParam - 1) * DAY);
  const rangeStart = istDayStart(from);
  const rangeEnd = new Date(istDayStart(to).getTime() + DAY);
  const ruleFilter = Number(one(sp.rule)) || 0;
  const qs = (extra: Record<string, string | number | null>) => {
    const p = new URLSearchParams();
    const base = { ...(custom ? { from: ymd(from), to: ymd(to) } : { days: daysParam }), ...(ruleFilter ? { rule: ruleFilter } : {}), ...extra };
    for (const [k, v] of Object.entries(base)) if (v != null && v !== "") p.set(k, String(v));
    return `/timeline?${p}`;
  };

  const [drums, todayData] = await Promise.all([
    prisma.drum.findMany({
      where: {
        ...drumScope(),
        // Drums whose curing started in the period, and drums unloaded in it that are not in a tank yet.
        // shortcut: a drum cured before the period and still open is left out (old October drums never marked sent
        // would fill the page); the Today cards above cover what is still open.
        OR: [{ curingLogs: { some: { curingStartAt: { gte: rangeStart, lt: rangeEnd } } } }, { curingLogs: { none: {} }, unloadDate: { gte: from, lte: to } }],
      },
      include: CONCERN_INCLUDE,
      orderBy: { unloadDate: "asc" },
      take: CAP,
    }),
    todayCards(now),
  ]);
  const win = readingWindow(drums, now);
  const readings = win ? await tankReadings(new Date(win[0].getTime() - DAY), win[1]) : new Map();

  const all = drums.map((d) => {
    const tw = tower(d);
    const rules = drumRules(tw, readings, now);
    return { d, tw, rules, red: rules.filter((r) => r.level === "red").length, amber: rules.filter((r) => r.level === "amber").length };
  });
  // Tiles count only drums whose curing started in the period (or that are still waiting for a tank).
  const inPeriod = all.filter(({ tw, d }) => (tw.cycles[0] ? tw.cycles[0].start >= rangeStart && tw.cycles[0].start < rangeEnd : d.unloadDate >= from && d.unloadDate <= to));
  const periodDays = Array.from({ length: Math.round((rangeEnd.getTime() - rangeStart.getTime()) / DAY) }, (_, i) => new Date(from.getTime() + i * DAY));
  const tiles = RULES.map((rule, i) => {
    const rs = inPeriod.map((x) => x.rules[i]);
    return { rule, stats: tileStats(rs), points: trend(rs, periodDays), drums: rs.filter((r) => r.level !== "grey").length };
  });
  // Rule 8 (fail drum recovery): the drums of the period whose first test failed, for its two-part tile and its list.
  const failed = inPeriod.flatMap((x) => (x.rules[7].recovery ? [{ d: x.d, v: x.rules[7].recovery }] : [])).sort((a, b) => (b.v.failAt ?? b.v.recureAt!).getTime() - (a.v.failAt ?? a.v.recureAt!).getTime());
  const recovery = recoveryStats(failed.map((f) => f.v));
  const rows = all
    .filter((x) => !ruleFilter || ["red", "amber"].includes(x.rules[ruleFilter - 1].level))
    .sort((a, b) => b.red - a.red || b.amber - a.amber || (a.d.curingLogs[0]?.lotNo ?? "").localeCompare(b.d.curingLogs[0]?.lotNo ?? "", "en", { numeric: true }));

  // Time axis: the period, to the end of its last day.
  const span = rangeEnd.getTime() - rangeStart.getTime();
  const pos = (d: Date) => Math.max(0, Math.min(100, ((d.getTime() - rangeStart.getTime()) / span) * 100));
  const seg = (a: Date, b: Date) => ({ left: `${pos(a)}%`, width: `${Math.max(0, pos(b) - pos(a))}%` });

  return (
    <div className="space-y-5 bg-white text-slate-900">
      {/* Header + period */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold" style={{ color: C.navy }}>Curing Control Tower</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Kharagpur Sioplas 3 &amp; 4 · {t("drums into tank {from}–{to} {year}", { from: dayName(from), to: dayName(to), year: to.getUTCFullYear() })} · {t("most red first")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-slate-600">{t("Period")}</span>
          {[7, 15, 30].map((n) => (
            <Chip key={n} href={qs({ days: n, from: null, to: null })} on={!custom && daysParam === n}>{t("{n} days", { n })}</Chip>
          ))}
          <details className="relative">
            <summary className={`flex min-h-9 cursor-pointer list-none items-center rounded-full border px-4 ${custom ? "border-transparent font-bold text-white" : "border-slate-300"}`} style={custom ? { background: C.navy } : undefined}>
              {t("Own dates")}
            </summary>
            <form action="/timeline" className="absolute right-0 z-10 mt-2 flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-lg">
              <label className="text-xs text-slate-600">{t("From")} <input type="date" name="from" defaultValue={ymd(from)} className="mt-0.5 block rounded border border-slate-300 p-1.5" /></label>
              <label className="text-xs text-slate-600">{t("To")} <input type="date" name="to" defaultValue={ymd(to)} className="mt-0.5 block rounded border border-slate-300 p-1.5" /></label>
              <button className="min-h-9 rounded-md px-3 text-sm font-bold text-white" style={{ background: C.navy }}>{t("Show")}</button>
            </form>
          </details>
        </div>
      </div>

      {/* Today */}
      <section>
        <h2 className="mb-2 text-base font-bold" style={{ color: C.navy }}>{t("Today")} – {when(now).replace(/:\d\d /, " ").replace(/^(\d+-\w+) /, "$1, ")}</h2>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-[1fr_1fr_1fr_1.6fr_1fr]">
          <ActionCard color={C.navy} title={`🛢 ${t("In tank now")}`} owner={todayData.lastReading && t(todayData.lastReading.tpl, todayData.lastReading.params)}>
            {todayData.tanks.map((tk) => (
              <p key={tk.n}>
                <b>{t("Tank {n}", { n: tk.n })}</b> · {tk.drum ? <>{t("Drum {no}", { no: tk.drum })} · {Math.floor(tk.hours!)} h</> : t("empty")}
                {tk.c != null && <> · {Math.round(tk.c)}°</>}
              </p>
            ))}
          </ActionCard>
          <ActionCard color={C.amber} title={`🧪 ${t("Test due (48 h)")}`} owner={t("Responsible · {who}", { who: "Suvajit" })}>
            {todayData.testDue.length ? todayData.testDue.map((x) => (
              <p key={x.id} className={x.overdue ? "text-red-700" : undefined}><b>{x.drumNo}</b>{x.lotNo && ` · ${t("Lot {lot}", { lot: x.lotNo })}`} · {t(x.overdue ? "overdue since {time}" : "due {time}", { time: when(x.due) })}</p>
            )) : <p className="text-slate-500">{t("Nothing due")}</p>}
          </ActionCard>
          <ActionCard color={C.green} title={`🚚 ${t("Passed – not sent yet")}`} owner={t("Responsible · {who}", { who: "Prasenjit" })}>
            {todayData.passed.length ? todayData.passed.map((p) => (
              <p key={p.drumNo + p.lotNo}><b>{p.drumNo}</b>{p.lotNo && ` · ${t("Lot {lot}", { lot: p.lotNo })}`}{p.at && ` · ${t("pass {day}", { day: shortDay(p.at) })}`}</p>
            )) : <p className="text-slate-500">{t("Nothing waiting")}</p>}
            {todayData.covered.length > 0 && (
              <>
                <p className="mt-1.5 font-semibold text-slate-600">{t("Covered conductors (exclusions)")}</p>
                {todayData.covered.map((p) => (
                  <p key={p.drumNo + p.lotNo} className="text-slate-600"><b>{p.drumNo}</b>{p.lotNo && ` · ${t("Lot {lot}", { lot: p.lotNo })}`}{p.at && ` · ${t("pass {day}", { day: shortDay(p.at) })}`}</p>
                ))}
              </>
            )}
            {todayData.olderOpen > 0 &&<p className="text-slate-500">{t("+ {n} older drums (tested over 30 days ago) – status still pass / fail", { n: todayData.olderOpen })}</p>}
          </ActionCard>
          <ActionCard color={C.red} title={`⚠ ${t("Fail – re-cure / retest pending")}`} owner={t("Responsible · {who}", { who: "Suvajit + Mukesh › MD" })}>
            {todayData.failed.length ? (
              <>
                <p>{todayData.failed.slice(0, 8).map((f, i) => <span key={f.drumNo + i}>{i > 0 && " · "}<b className={f.sent ? "text-red-700" : undefined}>{f.drumNo}</b> ({shortDay(f.at)})</span>)}</p>
                {todayData.failed.some((f) => f.sent) && <p className="text-red-700">{t("Sent to Poly Park:")} {todayData.failed.filter((f) => f.sent).map((f) => f.drumNo).join(", ")}</p>}
                {todayData.failed.length > 8 && <p className="text-slate-600">{t("+ {n} older on hold", { n: todayData.failed.length - 8 })}</p>}
              </>
            ) : <p className="text-slate-500">{t("None")}</p>}
          </ActionCard>
          <ActionCard color={C.grey} title={`⏱ ${t("Not in tank yet")}`} owner={t("Responsible · {who}", { who: "Kuntal" })}>
            {todayData.notIn.map((d) => <p key={d.id}><b>{d.drumNo}</b> · {d.unloadedAt ? t("{time} since unload", { time: fmtDuration(hoursBetween(d.unloadedAt, now)) }) : t("unloaded {day}", { day: shortDay(d.unloadDate) })}</p>)}
            {todayData.noTime && <p className="text-slate-500">{t("Unload time is not coming from ERP – cannot check")}</p>}
            {!todayData.notIn.length && !todayData.noTime && <p className="text-slate-500">{t("None")}</p>}
          </ActionCard>
        </div>
      </section>

      {/* 9 rule tiles */}
      <section>
        <h2 className="mb-2 text-base font-bold" style={{ color: C.navy }}>
          {t("Last {n} days · rules", { n: periodDays.length })} (<span className="text-green-700">{t("green met")}</span> · <span className="text-amber-600">{t("amber close")}</span> · <span className="text-red-700">{t("red broken")}</span>)
          {ruleFilter > 0 && <Link href={qs({ rule: null })} className="ml-3 text-sm font-medium text-blue-700 underline">{t("Show all drums")}</Link>}
        </h2>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-9">
          {tiles.map(({ rule, stats, points, drums: n }) => (
            <Link
              key={rule.n}
              href={qs({ rule: ruleFilter === rule.n ? null : rule.n })}
              aria-pressed={ruleFilter === rule.n}
              className={`block rounded-xl bg-slate-50 p-3 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 ${ruleFilter === rule.n ? "ring-2" : ""}`}
              style={{ borderTop: `6px solid ${LEVEL_BG[stats.border] === C.none ? C.grey : LEVEL_BG[stats.border]}`, ...(ruleFilter === rule.n ? ({ "--tw-ring-color": C.navy } as CSSProperties) : {}) }}
            >
              <p className="min-h-10 text-sm leading-tight font-bold">
                <span className="mr-1.5 inline-flex size-5 items-center justify-center rounded-full text-[11px] text-white" style={{ background: C.navy }}>{rule.n}</span>
                {lang === "hi" ? rule.hi : rule.en}
              </p>
              {rule.n === 8 ? (
                <>
                  <Part label={t("Re-cured")} n={recovery.recured} of={recovery.failed} c={recovery.recure} />
                  <Part label={t("Passed after re-cure")} n={recovery.passed} of={recovery.recured} c={recovery.pass} />
                  <p className="mt-1.5 text-[11px] text-slate-400">{t("{n} failed drums", { n: recovery.failed })}</p>
                  {recovery.sentWithout > 0 && <p className="text-[11px] font-semibold text-red-700">{t("{n} sent without recovery", { n: recovery.sentWithout })}</p>}
                </>
              ) : (
                <>
                  <div className="my-2 flex h-3 overflow-hidden rounded-full bg-slate-200" aria-hidden>
                    <span style={{ width: `${stats.green}%`, background: C.green }} />
                    <span style={{ width: `${stats.amber}%`, background: C.amber }} />
                    <span style={{ width: `${stats.red}%`, background: C.red }} />
                  </div>
                  <p className="flex justify-between text-sm font-semibold tabular-nums">
                    <span className="text-green-700">{stats.green}%</span>
                    <span className="text-amber-600">{stats.amber}%</span>
                    <span className="text-red-700">{stats.red}%</span>
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-400">{t("{n} drums · {days} days trend", { n, days: periodDays.length })}</p>
                  <Spark points={points} days={periodDays.length} />
                </>
              )}
            </Link>
          ))}
        </div>
      </section>

      {/* Rule 8 tapped: every failed drum of the period with its fail, re-cure, retest and sent dates */}
      {ruleFilter === 8 && (
        <section className="overflow-x-auto">
          <h2 className="mb-2 text-base font-bold" style={{ color: C.navy }}>{t("Failed drums – recovery")}</h2>
          {failed.length === 0 ? (
            <p className="text-sm text-slate-500">{t("No drum failed its first test in this period.")}</p>
          ) : (
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-1.5 pr-3 font-bold">{t("Drum")}</th>
                  <th className="py-1.5 pr-3 font-bold">{t("Fail date")}</th>
                  <th className="py-1.5 pr-3 font-bold">{t("Re-cure date")}</th>
                  <th className="py-1.5 pr-3 font-bold">{t("Retest result")}</th>
                  <th className="py-1.5 font-bold">{t("Sent date")}</th>
                </tr>
              </thead>
              <tbody>
                {failed.map(({ d, v }) => (
                  <tr key={d.id} className="border-b border-slate-100">
                    <td className="py-2 pr-3"><Link href={`/drums/${d.id}`} className="font-bold hover:underline focus-visible:outline-2 focus-visible:outline-blue-700">{t("Drum {no}", { no: d.drumNo })}</Link></td>
                    <td className="py-2 pr-3 text-red-700">{v.failAt ? shortDay(v.failAt) : <span className="text-slate-500">{t("Not entered")}</span>}</td>
                    <td className="py-2 pr-3 font-semibold" style={{ color: v.recure === "grey" ? undefined : LEVEL_BG[v.recure] }}>{v.recureAt ? shortDay(v.recureAt) : t(v.recure === "grey" ? "Failed less than 24 h ago" : "Not re-cured")}</td>
                    <td className="py-2 pr-3 font-semibold">{v.retest == null ? <span className="font-normal text-slate-500">{t("Not entered")}</span> : v.retest ? <span className="text-green-700">{t("Pass")}</span> : <span className="text-red-700">{t("Fail")}</span>}</td>
                    <td className="py-2">
                      {v.sentAt ? shortDay(v.sentAt) : "–"}
                      {v.sentWithout && <span className="ml-2 rounded-full px-2 py-0.5 text-[11px] font-bold text-white" style={{ background: C.red }}>{t("Sent without recovery")}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}

      {/* Drum rows */}
      <section className="overflow-x-auto">
        <div className="min-w-[1100px]">
          <div className="flex items-end border-b border-slate-200 pb-1.5 text-xs">
            <span className="w-56 shrink-0 text-slate-500">{t("Drum · Lot · Tank")} {ruleFilter > 0 && <>{t("(drums that broke rule {n})", { n: ruleFilter })}</>}</span>
            <div className="relative h-5 flex-1">
              {periodDays.map((d, i) => (
                <span key={i} className="absolute font-bold whitespace-nowrap text-slate-600" style={{ left: `${pos(istDayStart(d))}%` }}>
                  {periodDays.length > 16 && i % 2 ? "" : dayName(d)}
                </span>
              ))}
            </div>
            <div className="ml-4 flex shrink-0 gap-1">
              {RULES.map((r) => <span key={r.n} className="w-6 text-center font-bold" style={{ color: C.navy }}>{r.n}</span>)}
            </div>
          </div>
          {rows.length === 0 && <p className="py-8 text-center text-sm text-slate-500">{t(ruleFilter ? "No drums in this period broke this rule." : "No drums in this period.")}</p>}
          <ol>
            {rows.map(({ d, tw, rules }) => {
              const b = badge(d);
              const first = tw.cycles[0];
              const allTests = tw.cycles.flatMap((c) => c.tests);
              const firstTest = allTests[0];
              const sent = tw.cycles.at(-1)?.sentAt ?? null;
              const curing = tw.cycles.at(-1) && !tw.cycles.at(-1)!.end;
              const lot = d.curingLogs[0]?.lotNo;
              const tankNo = first?.tankNo;
              return (
                <li key={d.id} className="flex h-14 items-center border-b border-slate-100">
                  <Link href={`/drums/${d.id}`} className="w-56 shrink-0 leading-tight hover:underline focus-visible:outline-2 focus-visible:outline-blue-700">
                    <span className="text-base font-bold">{t("Drum {no}", { no: d.drumNo })}</span>
                    <span className="ml-1.5 rounded-full px-2 py-0.5 align-[2px] text-[11px] font-bold text-white" style={{ background: b.bg }}>{t(b.label)}</span>
                    <span className="block text-xs text-slate-500">
                      {[lot && t("Lot {lot}", { lot }), tankNo ? t("Tank {n}", { n: tankNo }) : d.curingLogs[0] ? t("Steam") : null, sizeTag(d.coreItem).split(" · ").at(-1)].filter(Boolean).join(" · ") || d.line.name}
                    </span>
                  </Link>
                  <div className="relative h-14 flex-1">
                    {periodDays.map((day, i) => <span key={i} className="absolute inset-y-0 w-px bg-slate-100" style={{ left: `${pos(istDayStart(day))}%` }} aria-hidden />)}
                    {d.unloadedAt && <Seg style={{ ...seg(d.unloadedAt, first?.start ?? now), top: 22, height: 12, background: C.grey }} tip={t("Unload → tank: {time}", { time: when(d.unloadedAt) })} />}
                    {tw.cycles.map((c, ci) => {
                      const end = c.end ?? now;
                      const after = tw.cycles[ci + 1]?.start ?? (ci === tw.cycles.length - 1 ? (sent ?? now) : end);
                      return (
                        <span key={ci}>
                          <span className="absolute overflow-hidden rounded-md shadow-[0_0_0_2px_#fff]" style={{ ...seg(c.start, end), top: 17, height: 22 }} title={`${t("Curing {from} → {to}", { from: when(c.start), to: c.end ? when(c.end) : t("running") })}${c.tankNo ? ` · ${t("Tank {n}", { n: c.tankNo })}` : ""}`}>
                            {tempSteps(c.tankNo != null ? (readings.get(c.tankNo) ?? []) : null, c.start, end).map((s, si) => (
                              <span
                                key={si}
                                className="absolute inset-y-0"
                                style={{ left: `${((s.from.getTime() - c.start.getTime()) / (end.getTime() - c.start.getTime() || 1)) * 100}%`, width: `${((s.to.getTime() - s.from.getTime()) / (end.getTime() - c.start.getTime() || 1)) * 100}%`, background: s.kind === "none" ? HATCH : s.kind === "navy" ? C.navy : C[s.kind] }}
                              />
                            ))}
                          </span>
                          {c.end && after > c.end && <Seg style={{ ...seg(c.end, after), top: 22, height: 12, background: C.light }} tip={t("After curing: {from} → {to}", { from: when(c.end), to: sent && after === sent ? t("sent {time}", { time: when(sent) }) : t("now") })} />}
                        </span>
                      );
                    })}
                    {firstTest && (
                      <span className="absolute top-3.5 flex size-7 -translate-x-1/2 items-center justify-center rounded-full border-[3px] border-white text-sm font-extrabold text-white" style={{ left: `${pos(firstTest.at)}%`, background: firstTest.pass ? C.green : C.red }} title={`${t(firstTest.pass ? "First hot set Pass" : "First hot set Fail")} · ${shortDay(firstTest.at)}`}>
                        {firstTest.pass ? "✓" : "×"}
                      </span>
                    )}
                    {sent && <span className="absolute top-9 -translate-x-1/2 text-xs" style={{ left: `${pos(sent)}%`, color: C.navy }} title={t("Sent {day}", { day: shortDay(sent) })}>▲</span>}
                    {curing && now < rangeEnd && <span className="absolute top-[18px] pl-1.5 text-xs font-bold" style={{ left: `${pos(now)}%`, color: C.navy }}>{t("curing…")}</span>}
                  </div>
                  <div className="ml-4 flex shrink-0 gap-1">
                    {rules.map((r, i) => <RuleDot key={i} n={i + 1} r={r} t={t} name={lang === "hi" ? RULES[i].hi : RULES[i].en} />)}
                  </div>
                </li>
              );
            })}
          </ol>
          {drums.length === CAP && <p className="mt-2 text-xs text-slate-500">{t("Showing the first {n} drums – pick fewer days to see the rest.", { n: CAP })}</p>}
        </div>
      </section>

      {/* Legend */}
      <ul className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-slate-600" aria-label={t("Legend")}>
        <Key bg={C.grey}>{t("wait before tank")}</Key>
        <Key bg={C.navy}>{t("Curing ≥ 88°")}</Key>
        <Key bg={C.amber}>85–88°</Key>
        <Key bg={C.red}>{t("below 85°")}</Key>
        <Key bg={HATCH}>{t("no reading (over 2 h)")}</Key>
        <Key bg={C.light}>{t("after curing → sent")}</Key>
        <li>✓ / × {t("hot set result")}</li>
        <li><span style={{ color: C.navy }}>▲</span> {t("sent")}</li>
        <li className="ml-auto">{t("1–9 = rules")} · <b className="text-green-700">{t("green")}</b> {t("met")} · <b className="text-amber-600">{t("amber")}</b> {t("close")} · <b className="text-red-700">{t("red")}</b> {t("broken")} · {t("grey = no data")}</li>
      </ul>
    </div>
  );
}

function Chip({ href, on, children }: { href: string; on: boolean; children: ReactNode }) {
  return (
    <Link href={href} aria-current={on ? "page" : undefined} className={`flex min-h-9 items-center rounded-full border px-4 ${on ? "border-transparent font-bold text-white" : "border-slate-300 hover:bg-slate-50"}`} style={on ? { background: C.navy } : undefined}>
      {children}
    </Link>
  );
}

function ActionCard({ color, title, owner, children }: { color: string; title: string; owner: string | null; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-slate-200 p-3" style={{ borderLeft: `7px solid ${color}` }}>
      <h3 className="mb-1 text-[15px] font-bold">{title}</h3>
      <div className="text-sm leading-relaxed">{children}</div>
      {owner && <p className="mt-1.5 text-xs text-slate-500">{owner}</p>}
    </div>
  );
}

/** One part of the rule 8 tile: "label", n / of · %, and a bar split by colour (grey = waiting). */
function Part({ label, n, of, c }: { label: string; n: number; of: number; c: Record<RuleLevel, number> }) {
  return (
    <div className="mt-2">
      <p className="text-[11px] leading-tight text-slate-600">{label}</p>
      <p className="text-sm font-semibold tabular-nums">{n} / {of}{of > 0 && ` · ${Math.round((n / of) * 100)}%`}</p>
      <div className="mt-1 flex h-3 overflow-hidden rounded-full bg-slate-200" aria-hidden>
        {(["green", "amber", "red", "grey"] as const).map((k) => c[k] > 0 && <span key={k} style={{ flexGrow: c[k], background: k === "grey" ? C.light : LEVEL_BG[k] }} />)}
      </div>
    </div>
  );
}

function Seg({ style, tip }: { style: CSSProperties; tip: string }) {
  return <span className="absolute rounded-full" style={style} title={tip} />;
}

function RuleDot({ n, r, t, name }: { n: number; r: RuleResult; t: T; name: string }) {
  const text = say(t, r.msg, r.text);
  return (
    <span
      className={`flex size-6 items-center justify-center rounded-md text-[11px] font-bold ${r.level === "grey" ? "text-slate-400" : "text-white"}`}
      style={{ background: LEVEL_BG[r.level] }}
      title={`${n}. ${name}: ${text}`}
      aria-label={t("Rule {n} {name}: {level} – {text}", { n, name, level: t(r.level === "grey" ? "no data" : r.level), text })}
    >
      {n}
    </span>
  );
}

function Spark({ points, days }: { points: { day: number; pct: number }[]; days: number }) {
  if (!points.length) return <div className="h-10" />;
  const x = (d: number) => 4 + (days > 1 ? d / (days - 1) : 0) * 192;
  const y = (p: number) => 4 + ((100 - p) / 100) * 30;
  const last = points.at(-1)!;
  return (
    <svg viewBox="0 0 200 38" className="mt-1 h-10 w-full" aria-hidden>
      <line x1="4" y1={y(90)} x2="196" y2={y(90)} stroke="#c4edc6" strokeDasharray="3 3" />
      <polyline points={points.map((p) => `${x(p.day)},${y(p.pct)}`).join(" ")} fill="none" stroke={C.navy} strokeWidth="2.2" />
      <circle cx={x(last.day)} cy={y(last.pct)} r="3" fill={C.navy} />
    </svg>
  );
}

function Key({ bg, children }: { bg: string; children: ReactNode }) {
  return <li><i className="mr-1.5 inline-block h-3 w-6 rounded-full align-[-1px]" style={{ background: bg }} />{children}</li>;
}

/** The five "Today" cards (spec §3), live at page load. */
async function todayCards(now: Date) {
  const [open, lastRow, testDue, tested, olderOpen, notIn] = await Promise.all([
    prisma.curingLog.findMany({
      where: { curingEndAt: null, curingStartAt: { gte: new Date(now.getTime() - 7 * DAY) } },
      orderBy: { curingStartAt: "desc" },
      select: { coreDrumNo: true, curingStartAt: true, chamberTankText: true, curingUnit: { select: { name: true } } },
    }),
    prisma.boilerTempLog.findFirst({ orderBy: [{ date: "desc" }, { time: "desc" }], select: { date: true, time: true, tank1C: true, tank2C: true, tank3C: true, operator: true } }),
    prisma.curingLog.findMany({
      where: { ...logScope(), curingEndAt: { not: null }, hotSetTests: { none: {} }, testDueAt: { lte: new Date(now.getTime() + 2 * DAY), gte: new Date(now.getTime() - 7 * DAY) } },
      orderBy: { testDueAt: "asc" },
      select: { id: true, lotNo: true, testDueAt: true, drum: { select: { drumNo: true } } },
    }),
    // Pass / fail go by the test results of the last 30 days, not the drum status (old drums never marked sent keep a stale status).
    prisma.drum.findMany({
      where: { ...drumScope(), hotSetTests: { some: { testedAt: { gte: new Date(now.getTime() - 30 * DAY) } } } },
      select: {
        drumNo: true,
        coreItem: true,
        curingLogs: { orderBy: { cycleNo: "asc" }, select: { lotNo: true, sentDate: true, requisition: { select: { dispatchedAt: true } }, hotSetTests: { orderBy: { testedAt: "asc" }, select: { testedAt: true, result: true } } } },
      },
    }),
    prisma.drum.count({ where: { ...drumScope(), status: { in: ["PASSED", "REQUISITION_RAISED", "FAILED"] }, hotSetTests: { none: { testedAt: { gte: new Date(now.getTime() - 30 * DAY) } } } } }),
    prisma.drum.findMany({
      where: { ...drumScope(), curingLogs: { none: {} }, OR: [{ status: "MISSING" }, { status: "MADE", unloadDate: { gte: new Date(istDay(now).getTime() - 3 * DAY) } }] },
      orderBy: { unloadDate: "desc" },
      select: { id: true, drumNo: true, unloadDate: true, unloadedAt: true },
    }),
  ]);
  const tanks = [1, 2, 3].map((n) => {
    const l = open.find((x) => tankOf(x) === n);
    const c = lastRow?.[`tank${n}C` as "tank1C"];
    return { n, drum: l?.coreDrumNo ?? null, hours: l ? hoursBetween(l.curingStartAt, now) : null, c: c == null ? null : Number(c) };
  }).reverse();
  // Each tested drum's latest result (a later pass clears a fail) and whether its last cycle went to Polypark.
  const outcomes = tested.flatMap((d) => {
    const last = d.curingLogs.flatMap((l) => l.hotSetTests).at(-1);
    const cyc = d.curingLogs.at(-1);
    return last ? [{ drumNo: d.drumNo, lotNo: cyc?.lotNo ?? null, last, sent: !!(cyc?.sentDate ?? cyc?.requisition?.dispatchedAt), covered: COVERED_CONDUCTOR.test(d.coreItem) }] : [];
  });
  // Covered conductors are excluded from the Polypark transfer: listed apart, never as "not sent yet".
  const passedOpen = outcomes.filter((o) => o.last.result === "PASS" && !o.sent).map((o) => ({ drumNo: o.drumNo, lotNo: o.lotNo, at: o.last.testedAt, covered: o.covered }));
  const lastAt = lastRow?.time ? new Date(istDayStart(lastRow.date).getTime() + (Number(lastRow.time.slice(0, 2)) * 60 + Number(lastRow.time.slice(3, 5))) * 60_000) : null;
  return {
    tanks,
    lastReading: lastRow ? { tpl: lastRow.operator ? "Last reading {at} · {who}" : "Last reading {at}", params: { at: lastAt ? when(lastAt).split(" ").slice(1).join(" ") : shortDay(lastRow.date), who: lastRow.operator ?? "" } } : null,
    testDue: testDue.map((t) => ({ id: t.id, drumNo: t.drum?.drumNo ?? "?", lotNo: t.lotNo, due: t.testDueAt!, overdue: t.testDueAt! < now })),
    passed: passedOpen.filter((p) => !p.covered),
    covered: passedOpen.filter((p) => p.covered),
    failed: outcomes.filter((o) => o.last.result === "FAIL").map((o) => ({ drumNo: o.drumNo, at: o.last.testedAt, sent: o.sent })).sort((a, b) => b.at.getTime() - a.at.getTime()),
    olderOpen,
    notIn: notIn.filter((d) => d.unloadedAt),
    noTime: notIn.some((d) => !d.unloadedAt),
  };
}
