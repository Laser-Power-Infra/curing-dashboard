// Failure analysis (guidelines §7): possible reasons per failed drum, fail % by group, weekly first-test pass rate.
// Reasons come from the six concern checks of the failed cycle – nothing typed by hand.
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { getSettings } from "@/lib/settings";
import { drumScope } from "@/lib/scope";
import { fmtDateOnly, fmtPct, hoursBetween, istDay, sizeTag } from "@/lib/format";
import { isCheckEntry, reasonChecks } from "@/lib/concerns";
import { Card, Chip, EmptyState, PageHeader, SEG, segItem } from "@/components/ui";
import { Icon } from "@/components/ui/icons";
import { ReasonPills } from "@/components/concerns";
import { one, type SP } from "@/components/drums/shared";
import { getT, say } from "@/lib/i18n";
import { shiftOf } from "@/services/rules";
import { CONCERN_INCLUDE, drumConcerns, mediumOf, readingWindow, tankName, tankReadings, type ConcernDrum } from "@/services/concern-data";

const DAY = 86_400_000;
const PERIODS = [30, 60, 90];
const WEEKS = 6;

type Row = { failed: boolean; groups: Record<string, string> };

/** Fail % per value of each group, e.g. compound → { "Kalpana": 6 %, … }. */
function failBy(rows: Row[], group: string) {
  const m = new Map<string, { n: number; fail: number }>();
  for (const r of rows) {
    const k = r.groups[group];
    if (!k) continue;
    const g = m.get(k) ?? { n: 0, fail: 0 };
    g.n++;
    if (r.failed) g.fail++;
    m.set(k, g);
  }
  return [...m].map(([label, g]) => ({ label, n: g.n, pct: (g.fail / g.n) * 100 })).sort((a, b) => a.label.localeCompare(b.label));
}

export default async function AnalysisPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const days = PERIODS.includes(Number(one(sp.days))) ? Number(one(sp.days)) : 30;
  const now = new Date();
  const since = new Date(now.getTime() - days * DAY);
  const weeksFrom = new Date(istDay(now).getTime() - (WEEKS * 7 - 1) * DAY);
  const [settings, t, shifts, drums] = await Promise.all([
    getSettings(),
    getT(),
    prisma.shiftDef.findMany({ where: { active: true } }),
    // Drums whose first curing cycle was tested in the window (or in the weekly-trend weeks).
    prisma.drum.findMany({
      where: { ...drumScope(), curingLogs: { some: { cycleNo: 1, hotSetTests: { some: { testedAt: { gte: since < weeksFrom ? since : weeksFrom } } } } } },
      include: CONCERN_INCLUDE,
    }),
  ]);
  const win = readingWindow(drums, now);
  const readings = win ? await tankReadings(win[0], win[1]) : new Map();

  // One row per tested cycle: the checks as they stood for that cycle.
  const cycles = drums.flatMap((d) =>
    d.curingLogs.flatMap((l) => {
      const test = l.hotSetTests.at(-1);
      if (!test) return [];
      const upto: ConcernDrum = { ...d, status: test.result === "FAIL" ? "FAILED" : "PASSED", curingLogs: d.curingLogs.filter((x) => x.cycleNo <= l.cycleNo) };
      const checks = drumConcerns(upto, readings, test.testedAt, settings);
      const loadH = d.unloadedAt && d.curingLogs[0] ? hoursBetween(d.unloadedAt, d.curingLogs[0].curingStartAt) : null;
      return [
        {
          d,
          l,
          t: test,
          checks,
          doubtful: isCheckEntry(checks),
          failed: test.result === "FAIL",
          groups: {
            Compound: l.xlpeCompound ?? "",
            Product: sizeTag(d.coreItem) || d.coreItem,
            Tank: tankName(l) ?? "",
            "Steam vs water": mediumOf(l) ?? "",
            // The shift the drum went into the tank (MD's developer guide 14-Dec-2026 §8.6: failures by shift).
            "Shift (curing start)": shifts.find((s) => s.code === shiftOf(l.curingStartAt, shifts))?.name ?? "",
            Loading: loadH == null ? "" : loadH > settings.curingStartLimitHours ? t("Loaded after {h} h", { h: settings.curingStartLimitHours }) : t("Loaded within {h} h", { h: settings.curingStartLimitHours }),
            Recipe: !l.recipe ? t("No recipe") : l.recipe.status === "APPROVED" && l.recipe.inUse ? t("Approved recipe") : t("Trial recipe"),
            Test: l.cycleNo === 1 ? t("First test") : t("Retest"),
            "Material age / batch": l.materialBatch ?? "",
          },
        },
      ];
    }),
  );
  // "Check entry" rows stay out of every percentage until Suvajit confirms them.
  const inWindow = cycles.filter((c) => c.t.testedAt >= since);
  const counted = inWindow.filter((c) => !c.doubtful);
  const first = counted.filter((c) => c.l.cycleNo === 1);
  const failedList = inWindow.filter((c) => c.failed || c.doubtful).sort((a, b) => b.t.testedAt.getTime() - a.t.testedAt.getTime());

  const GROUPS = ["Compound", "Product", "Tank", "Steam vs water", "Shift (curing start)", "Loading", "Recipe", "Material age / batch"];
  const sections = [...GROUPS.map((g) => ({ g, rows: failBy(first, g) })), { g: "Test", rows: failBy(counted, "Test") }].filter((s) => s.rows.length);
  const top = Math.max(0, ...sections.flatMap((s) => s.rows.map((r) => r.pct)));

  // Weekly first-test pass rate, oldest week first.
  const weeks = Array.from({ length: WEEKS }, (_, i) => {
    const from = new Date(weeksFrom.getTime() + i * 7 * DAY);
    const to = new Date(from.getTime() + 7 * DAY);
    const w = cycles.filter((c) => !c.doubtful && c.l.cycleNo === 1 && istDay(c.t.testedAt) >= from && istDay(c.t.testedAt) < to);
    return { label: `W${i + 1}`, from, n: w.length, pct: w.length ? (w.filter((c) => !c.failed).length / w.length) * 100 : null };
  });
  const W = 320, H = 170, padL = 40, padR = 18, padT = 24, padB = 26;
  const wx = (i: number) => padL + (i * (W - padL - padR)) / (WEEKS - 1);
  const wy = (p: number) => H - padB - (p / 100) * (H - padT - padB);
  const pts = weeks.flatMap((w, i) => (w.pct == null ? [] : [{ ...w, x: wx(i), y: wy(w.pct) }]));
  const firstFails = first.filter((c) => c.failed).length;

  return (
    <div className="space-y-4">
      <PageHeader title={t("Failure analysis")} sub={t("Possible reasons for each failed drum, and fail % by group.")}>
        <nav aria-label={t("Period")} className={SEG}>
          {PERIODS.map((p) => (
            <Link key={p} href={`/analysis?days=${p}`} aria-current={p === days ? "page" : undefined} className={segItem(p === days)}>
              {t("{n} days", { n: p })}
            </Link>
          ))}
        </nav>
      </PageHeader>

      <p role="note" className="flex items-start gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 text-[13px] leading-5 text-slate-900"><Icon name="info" className="mt-px size-5 text-blue-700" /><span>
        {((p) => <>{p[0]}<strong>{p[1]}</strong>{p[2]}</>)(t("These are *possible* reasons, not proof: {fails} of {n} first tests failed in the last {days} days. Patterns firm up as data grows. Rows marked “Check entry” are kept out of the percentages until Suvajit confirms the result.", { fails: firstFails, n: first.length, days }).split("*"))}</span>
      </p>

      <Card title={t("Failed drums – possible reasons (last {days} days)", { days })}>
        {failedList.length === 0 ? (
          <EmptyState>{t("No failed or doubtful test in the last {days} days.", { days })}</EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-100 text-left text-xs font-medium text-slate-600">
                <tr><th className="px-2 py-2">{t("Lot / Drum")}</th><th className="px-2 py-2">{t("Tested")}</th><th className="px-2 py-2">{t("Product")}</th><th className="px-2 py-2">{t("Possible reasons")}</th></tr>
              </thead>
              <tbody>
                {failedList.map((c) => {
                  const reasons = reasonChecks(c.checks).map((x) => say(t, x.reasonMsg, x.reason!));
                  return (
                    <tr key={c.t.id} className="border-t border-slate-100 align-top">
                      <td className="px-2 py-2 whitespace-nowrap">
                        <Link href={`/drums/${c.d.id}`} className="font-mono font-medium text-blue-700 underline">{[c.l.lotNo, c.d.drumNo].filter(Boolean).join(" / ")}</Link>
                        {c.l.cycleNo > 1 && <span className="block text-xs text-slate-600">{t("retest, cycle {n}", { n: c.l.cycleNo })}</span>}
                      </td>
                      <td className="px-2 py-2 whitespace-nowrap">{fmtDateOnly(istDay(c.t.testedAt))} · {c.failed ? <Chip tone="red">{t("Fail")}</Chip> : <Chip tone="green">{t("Pass")}</Chip>}</td>
                      <td className="px-2 py-2 whitespace-nowrap">{sizeTag(c.d.coreItem) || c.d.coreItem}</td>
                      <td className="px-2 py-2">
                        {reasons.length ? (
                          <ReasonPills list={c.checks} />
                        ) : (
                          <span className="text-slate-600"><span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs">{t("No concern found")}</span> {t("– check material age / batch")}</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
        <Card title={t("Fail % by group")}>
          {sections.length === 0 ? (
            <EmptyState>{t("No tests in this period.")}</EmptyState>
          ) : (
            <div className="space-y-4">
              {sections.map((s) => (
                <section key={s.g} aria-label={t(s.g)}>
                  <h3 className="mb-1 text-xs font-semibold text-slate-600">{t(s.g === "Test" ? "First test vs retest" : s.g)}</h3>
                  <ul className="space-y-1">
                    {s.rows.map((r) => (
                      <li key={r.label} className="grid grid-cols-[minmax(8rem,12rem)_1fr] items-center gap-2 text-[13px]">
                        <span className="truncate text-slate-800" title={r.label}>{r.label}</span>
                        <span className="flex items-center gap-2">
                          <span className={`h-2 rounded-full ${top > 0 && r.pct === top ? "bg-st-red" : "bg-st-blue"}`} style={{ width: `${top ? Math.max(1, (r.pct / top) * 70) : 1}%` }} />
                          <span className="tabular-nums text-slate-900">{fmtPct(r.pct)}</span>
                          <span className="text-xs text-slate-600">{t("of {n} drums", { n: r.n })}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
              <p className="text-xs text-slate-600">{t("The group with the highest fail % is red; the others are blue. Fail % = failed first tests ÷ first tests in that group (retest row: all tests of that kind).")}</p>
            </div>
          )}
        </Card>

        <Card title={t("Weekly first-test pass rate")}>
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={t("Weekly first-test pass rate: {weeks}", { weeks: weeks.map((w) => `${w.label} ${w.pct == null ? t("no tests") : fmtPct(w.pct)}`).join(", ") })}>
            {[0, 50, 100].map((p) => (
              <g key={p}>
                <line x1={padL} x2={W - padR} y1={wy(p)} y2={wy(p)} className="stroke-slate-200" />
                <text x={padL - 6} y={wy(p) + 3} textAnchor="end" className="fill-slate-600 text-[12px]">{p}%</text>
              </g>
            ))}
            <polyline points={pts.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" strokeWidth={2} className="stroke-st-green" />
            {pts.map((p) => (
              <g key={p.label}>
                <circle cx={p.x} cy={p.y} r={3.5} className="fill-st-green" />
                <text x={p.x} y={p.y - 7} textAnchor="middle" className="fill-slate-800 text-[12px]">{fmtPct(p.pct)}</text>
              </g>
            ))}
            {weeks.map((w, i) => (
              <text key={w.label} x={wx(i)} y={H - 6} textAnchor="middle" className="fill-slate-600 text-[12px]">{w.label}</text>
            ))}
          </svg>
          <p className="text-xs text-slate-600">
            {t("W1 starts {from}, W{last} is the current week. First tests per week: {counts}.", { from: fmtDateOnly(weeks[0].from), last: WEEKS, counts: weeks.map((w) => w.n).join(" · ") })}
          </p>
        </Card>
      </div>

      {!first.some((c) => c.groups["Material age / batch"]) && <p className="text-xs text-slate-600">{t("Material age / batch is now asked in the curing entry; it appears above once drums with it are tested.")}</p>}
    </div>
  );
}
