// Drum timeline (guidelines §5): one row per drum, time left to right, one coloured bar per stage; red = a rule broken.
import Link from "next/link";
import type { CSSProperties } from "react";
import { prisma } from "@/lib/prisma";
import { getSettings } from "@/lib/settings";
import { drumScope } from "@/lib/scope";
import { fmtDateTime, fmtDuration, fmtM, hoursBetween, istDay, istDayStart, parseDateOnly, sizeTag } from "@/lib/format";
import { possibleReasons, type Concern } from "@/lib/concerns";
import { Card, EmptyState, Field, Input, PageHeader, Select } from "@/components/ui";
import { one, type SP } from "@/components/drums/shared";
import { CONCERN_INCLUDE, drumConcerns, readingWindow, tankReadings, type ConcernDrum } from "@/services/concern-data";

const DAY = 86_400_000;
// shortcut: at most this many drums drawn; narrow the dates or filters for more.
const CAP = 300;
const ymd = (d: Date) => d.toISOString().slice(0, 10);

type Bar = { from: Date; to: Date; cls: string; style?: CSSProperties; tip: string };
type Mark = { at: Date; kind: "pass" | "fail" | "sentEarly"; tip: string };

function journey(d: ConcernDrum, checks: Concern[], now: Date, limit: number, grace: number) {
  const bars: Bar[] = [];
  const marks: Mark[] = [];
  const first = d.curingLogs[0];
  if (d.unloadedAt) {
    const to = first?.curingStartAt ?? now;
    const h = hoursBetween(d.unloadedAt, to);
    bars.push({ from: d.unloadedAt, to, cls: h > limit ? "bg-st-red" : "bg-st-grey", tip: `Unload → tank: ${fmtDateTime(d.unloadedAt)} → ${first ? fmtDateTime(to) : "not yet"} · ${fmtDuration(h)}${h > limit ? ` – over the ${limit} h limit` : ""}` });
  }
  const tempBad = checks.some((c) => c.n === 2 && (c.level === "bad" || c.level === "warn"));
  d.curingLogs.forEach((l, i) => {
    const end = l.curingEndAt ?? now;
    const got = hoursBetween(l.curingStartAt, end);
    const plan = l.plannedCuringHrs == null ? null : Number(l.plannedCuringHrs);
    const under = l.curingEndAt && plan != null && got < plan;
    const extra = l.curingEndAt && plan != null && got > plan + 1;
    const latest = i === d.curingLogs.length - 1;
    bars.push({
      from: l.curingStartAt,
      to: end,
      cls: `${under ? "bg-st-red" : "bg-st-blue"} ${latest && tempBad ? "outline-2 outline-dashed outline-st-red outline-offset-1" : ""}`,
      style: extra ? { backgroundImage: "repeating-linear-gradient(45deg, transparent 0 4px, rgb(255 255 255 / .45) 4px 8px)" } : undefined,
      tip: `Curing${d.curingLogs.length > 1 ? ` (cycle ${l.cycleNo})` : ""}: ${fmtDateTime(l.curingStartAt)} → ${l.curingEndAt ? fmtDateTime(end) : "running"} · ${fmtDuration(got)}${plan != null ? ` of ${fmtDuration(plan)} recipe` : " · no recipe"}${under ? ` – under-cured by ${fmtDuration(plan! - got)}` : extra ? ` – ${fmtDuration(got - plan!)} extra` : ""}`,
    });
    if (!l.curingEndAt) return;
    const t = l.hotSetTests[0];
    const tEnd = t?.testedAt ?? now;
    const lateBy = l.testDueAt ? hoursBetween(l.testDueAt, tEnd) : null;
    bars.push({
      from: l.curingEndAt,
      to: tEnd,
      cls: lateBy != null && lateBy > grace ? "bg-st-red" : "bg-st-amber",
      tip: `Waiting for test: ${fmtDateTime(l.curingEndAt)} → ${t ? fmtDateTime(tEnd) : "not tested"}${l.testDueAt ? ` · due ${fmtDateTime(l.testDueAt)}` : ""}${lateBy != null && lateBy > grace ? ` – ${fmtDuration(lateBy)} late` : ""}`,
    });
    for (const x of l.hotSetTests) marks.push({ at: x.testedAt, kind: x.result === "PASS" ? "pass" : "fail", tip: `${x.result === "PASS" ? "Pass" : "Fail"} ${fmtDateTime(x.testedAt)}` });
  });
  const last = d.curingLogs.at(-1);
  const pass = d.curingLogs.flatMap((l) => l.hotSetTests).find((t) => t.result === "PASS");
  const sent = last?.sentDate ?? last?.requisition?.dispatchedAt ?? null;
  if (pass && (sent ?? (d.status === "PASSED" || d.status === "REQUISITION_RAISED" ? now : null)))
    bars.push({ from: pass.testedAt, to: sent ?? now, cls: "bg-st-purple", tip: `Passed → sent: ${fmtDateTime(pass.testedAt)} → ${sent ? fmtDateTime(sent) : "not sent yet"}` });
  if (sent && checks.some((c) => c.n === 5 && c.level === "bad")) marks.push({ at: sent, kind: "sentEarly", tip: `Sent ${fmtDateTime(sent)} before a Pass` });
  return { bars, marks };
}

export default async function TimelinePage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const now = new Date();
  const today = istDay(now);
  const to = parseDateOnly(one(sp.to)) ?? today;
  const from = parseDateOnly(one(sp.from)) ?? new Date(to.getTime() - 7 * DAY);
  const line = one(sp.line) || "";
  const party = one(sp.party) || "";
  const product = one(sp.product) || "";
  const onlyConcerns = one(sp.concerns) === "1";

  const range = { ...drumScope(), unloadDate: { gte: from, lte: to } };
  const [settings, lines, parties, products, drums] = await Promise.all([
    getSettings(),
    prisma.line.findMany({ where: { inScope: true }, orderBy: { name: "asc" }, select: { code: true, name: true } }),
    prisma.drum.groupBy({ by: ["party"], where: range, orderBy: { party: "asc" } }),
    prisma.drum.groupBy({ by: ["coreItem"], where: range, orderBy: { coreItem: "asc" } }),
    prisma.drum.findMany({
      where: { ...drumScope(line || undefined), unloadDate: { gte: from, lte: to }, ...(party && { party }), ...(product && { coreItem: product }) },
      orderBy: [{ unloadDate: "asc" }, { unloadedAt: { sort: "asc", nulls: "last" } }],
      take: CAP,
      include: CONCERN_INCLUDE,
    }),
  ]);
  const win = readingWindow(drums, now);
  const readings = win ? await tankReadings(win[0], win[1]) : new Map();

  const rows = drums
    .map((d) => {
      const checks = drumConcerns(d, readings, now, settings);
      return { d, checks, ...journey(d, checks, now, settings.curingStartLimitHours, settings.testOverdueGraceHours) };
    })
    .filter((r) => !onlyConcerns || r.checks.some((c) => c.level === "bad"));

  // Axis: the chosen days, stretched to the last event drawn (never past now).
  const start = istDayStart(from);
  const lastEvent = Math.max(istDayStart(to).getTime() + DAY, ...rows.flatMap((r) => [...r.bars.map((b) => b.to.getTime()), ...r.marks.map((m) => m.at.getTime())]));
  const end = istDayStart(istDay(new Date(lastEvent - 1))).getTime() + DAY;
  const span = Math.max(DAY, end - start.getTime());
  const pos = (d: Date) => Math.max(0, Math.min(100, ((d.getTime() - start.getTime()) / span) * 100));
  const days = Array.from({ length: Math.round(span / DAY) }, (_, i) => new Date(start.getTime() + i * DAY));
  const dayLabel = (d: Date, i: number) => {
    const t = istDay(d);
    return i === 0 || t.getUTCDate() === 1 ? `${t.getUTCDate()} ${t.toLocaleString("en", { month: "short", timeZone: "UTC" })}` : String(t.getUTCDate());
  };

  return (
    <div className="space-y-4">
      <PageHeader title="Drum timeline" sub="One row per drum, time left to right. Red = that stage broke a rule. Tap a row for the drum's full story." />

      <Card>
        <form className="grid grid-cols-2 items-end gap-3 sm:grid-cols-3 lg:grid-cols-7">
          <Field id="from" label="From"><Input id="from" name="from" type="date" defaultValue={ymd(from)} /></Field>
          <Field id="to" label="To"><Input id="to" name="to" type="date" defaultValue={ymd(to)} /></Field>
          <Field id="line" label="Line">
            <Select id="line" name="line" defaultValue={line}>
              <option value="">All</option>
              {lines.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
            </Select>
          </Field>
          <Field id="party" label="Party">
            <Select id="party" name="party" defaultValue={party}>
              <option value="">All</option>
              {parties.flatMap((p) => (p.party ? [<option key={p.party} value={p.party}>{p.party}</option>] : []))}
            </Select>
          </Field>
          <Field id="product" label="Product">
            <Select id="product" name="product" defaultValue={product}>
              <option value="">All</option>
              {products.map((p) => <option key={p.coreItem} value={p.coreItem}>{p.coreItem}</option>)}
            </Select>
          </Field>
          <label className="flex min-h-11 items-center gap-2 text-sm text-slate-800">
            <input type="checkbox" name="concerns" value="1" defaultChecked={onlyConcerns} className="size-5" /> Only drums with concerns
          </label>
          <button className="min-h-11 rounded-md bg-blue-700 px-4 text-sm font-medium text-(--on-solid) hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700">Show</button>
        </form>
      </Card>

      {rows.length === 0 ? (
        <EmptyState>No drums unloaded in these days{onlyConcerns ? " with a red flag" : ""}.</EmptyState>
      ) : (
        <Card>
          {drums.length === CAP && <p className="mb-2 text-sm text-slate-600">Showing the first {CAP} drums. Pick fewer days to see the rest.</p>}
          <div className="overflow-x-auto">
            <div className="min-w-[760px]">
              <div className="grid grid-cols-[9.5rem_1fr] border-b border-slate-200 pb-1 text-xs text-slate-600">
                <span>{rows.length} drums</span>
                <div className="relative h-4">
                  {days.map((d, i) => (
                    <span key={i} className="absolute -translate-x-1/2 tabular-nums" style={{ left: `${pos(d)}%` }}>{dayLabel(d, i)}</span>
                  ))}
                </div>
              </div>
              <ol>
                {rows.map(({ d, checks, bars, marks }) => {
                  const reasons = possibleReasons(checks);
                  const failed = d.status === "FAILED";
                  const note = [failed ? "Fail → re-cure" : null, checks.some((c) => c.n === 5 && c.level === "bad") ? "Sent before test!" : null, ...reasons].filter(Boolean).slice(0, 2).join(" · ");
                  const tail = Math.max(0, ...bars.map((b) => pos(b.to)), ...marks.map((m) => pos(m.at)));
                  return (
                    <li key={d.id}>
                      <Link href={`/drums/${d.id}`} className="grid grid-cols-[9.5rem_1fr] items-center border-b border-slate-100 py-1.5 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-blue-700">
                        <span className="leading-4">
                          <span className="block text-sm font-semibold text-slate-900">Drum {d.drumNo}</span>
                          <span className="text-xs text-slate-600">{[sizeTag(d.coreItem).split(" · ").at(-1), fmtM(d.lengthM)].filter(Boolean).join(" · ")}</span>
                        </span>
                        <span className="relative block h-6">
                          {days.map((day, i) => (
                            <span key={i} className="absolute inset-y-0 w-px bg-slate-100" style={{ left: `${pos(day)}%` }} aria-hidden />
                          ))}
                          {bars.map((b, i) => (
                            <span key={i} title={b.tip} className={`absolute top-1 h-4 min-w-1 rounded-sm ${b.cls}`} style={{ left: `${pos(b.from)}%`, width: `${Math.max(0.3, pos(b.to) - pos(b.from))}%`, ...b.style }} />
                          ))}
                          {marks.map((m, i) =>
                            m.kind === "sentEarly" ? (
                              <span key={i} title={m.tip} className="absolute top-0 -translate-x-1/2 text-lg leading-6 text-st-red" style={{ left: `${pos(m.at)}%` }}>▲</span>
                            ) : (
                              <span key={i} title={m.tip} className={`absolute top-1 size-4 -translate-x-1/2 rounded-full ring-2 ring-white ${m.kind === "pass" ? "bg-st-green" : "bg-st-red"}`} style={{ left: `${pos(m.at)}%` }} />
                            ),
                          )}
                          {note && (
                            <span className={`absolute top-0.5 text-xs font-medium whitespace-nowrap ${tail > 70 ? "-translate-x-full -ml-1 rounded bg-white/90 px-1" : "pl-2"} ${failed || note.includes("Sent") ? "text-red-800" : "text-amber-900"}`} style={{ left: `${tail}%` }}>
                              {note}
                            </span>
                          )}
                          <span className="sr-only">{bars.map((b) => b.tip).join(". ")}</span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ol>
            </div>
          </div>
          <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-slate-700" aria-label="Legend">
            <li><span className="mr-1 inline-block h-3 w-5 rounded-sm bg-st-grey align-middle" />Unload → tank (red if &gt; {settings.curingStartLimitHours} h)</li>
            <li><span className="mr-1 inline-block h-3 w-5 rounded-sm bg-st-blue align-middle" />Curing (red if under recipe, striped if over recipe + 1 h)</li>
            <li><span className="mr-1 inline-block h-3 w-5 rounded-sm bg-st-amber align-middle" />Waiting for test (red if late)</li>
            <li><span className="mr-1 inline-block h-3 w-5 rounded-sm bg-st-purple align-middle" />Passed → sent</li>
            <li><span className="mr-1 inline-block size-3 rounded-full bg-st-green align-middle" />Pass</li>
            <li><span className="mr-1 inline-block size-3 rounded-full bg-st-red align-middle" />Fail</li>
            <li><span className="mr-1 text-st-red">▲</span>Sent before test</li>
            <li><span className="mr-1 inline-block h-3 w-5 rounded-sm bg-st-blue align-middle outline-2 outline-dashed outline-st-red" />Dashed red border = tank temperature low or reading gap</li>
          </ul>
          <p className="mt-2 text-xs text-slate-600">Bars come from: unload time (ERP / SFG), curing start / end (Curing log), test time and result (Hot set test), requisition and sent date (Ready to send). Hover a bar for its times and rule.</p>
        </Card>
      )}
    </div>
  );
}
