// Boiler Log: shift grid + quick entry (guide 6.7, 3.4, rule 9).
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { can, viewer } from "@/lib/auth";
import { fmtDateOnly, fmtDateTime, fmtDuration, fmtKm, hoursBetween, istDay, istDayStart, parseDateOnly } from "@/lib/format";
import { Item } from "../drums/item";
import { Banner, Card, EmptyState, Field, Input, PageHeader, Select, Table, Textarea } from "@/components/ui";
import { DrumInfo } from "@/components/ui/server";
import { ActionForm } from "@/components/action-form";
import { saveBoilerTanks, saveReading } from "@/actions/boiler";
import { GAP_MAX_H } from "@/lib/concerns";
import { shiftCovered, tankGaps, type TankRow } from "@/lib/boiler-cover";
import { tankRows } from "@/services/concern-data";
import { currentShift, shiftWindow } from "@/lib/shifts";
import { PAGE_SIZE, facets, pageOf, searchOf, type SP } from "@/lib/table";
import type { Prisma } from "@/generated/prisma/client";
import { getT, type T } from "@/lib/i18n";

const DAYS = 14;
const TANKS = [1, 2, 3] as const;

/** Reading gaps per water tank (30-Nov point 1), with the boiler(s) that heat it; and, for masters, which tanks each boiler heats. */
function TankGaps({ rows, boilers, from, now, canEdit, t }: { rows: TankRow[]; boilers: { id: string; name: string; tankNos: number[] }[]; from: Date; now: Date; canEdit: boolean; t: T }) {
  return (
    <Card title={t("Reading gaps per tank – last {n} days", { n: DAYS })} className="mb-6">
      <p className="mb-2 text-sm text-slate-600">{t("From the Boiler Temp Log. A gap of more than {h} h between readings is red. A boiler's shift counts as read when one of the tanks it heats has a reading in that shift.", { h: GAP_MAX_H })}</p>
      <Table>
        <thead>
          <tr><th>{t("Tank")}</th><th>{t("Heated by")}</th><th>{t("Readings")}</th><th>{t("Longest gap")}</th><th>{t("Last reading")}</th></tr>
        </thead>
        <tbody>
          {TANKS.map((n) => {
            const g = tankGaps(rows, n, from, now);
            const sinceLast = g.last ? hoursBetween(g.last, now) : null;
            const by = boilers.filter((b) => b.tankNos.includes(n)).map((b) => b.name);
            return (
              <tr key={n}>
                <td className="font-medium whitespace-nowrap">{t("Water Tank {n}", { n })}</td>
                <td>{by.join(", ") || <span className="text-amber-900">{t("not linked yet")}</span>}</td>
                <td className="tabular-nums">{g.count}</td>
                <td className={`whitespace-nowrap tabular-nums ${g.gap > GAP_MAX_H ? "font-medium text-red-800" : ""}`}>
                  {fmtDuration(g.gap)}
                  {g.gapFrom && <span className="block text-xs font-normal text-slate-600">{t("from {at}", { at: fmtDateTime(g.gapFrom) })}</span>}
                </td>
                <td className={`whitespace-nowrap ${sinceLast == null || sinceLast > GAP_MAX_H ? "font-medium text-red-800" : ""}`}>
                  {g.last ? t("{at} ({d} ago)", { at: fmtDateTime(g.last), d: fmtDuration(sinceLast) }) : t("No reading")}
                </td>
              </tr>
            );
          })}
        </tbody>
      </Table>
      {canEdit && (
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {boilers.map((b) => (
            <ActionForm key={b.id} action={saveBoilerTanks} submit={t("Save tanks of {name}", { name: b.name })} variant="secondary">
              <input type="hidden" name="boilerId" value={b.id} />
              <fieldset>
                <legend className="mb-1 text-sm font-medium text-slate-800">{t("Tanks {name} heats", { name: b.name })}</legend>
                <div className="flex flex-wrap gap-4">
                  {TANKS.map((n) => (
                    <label key={n} className="flex min-h-11 items-center gap-2 text-sm">
                      <input type="checkbox" name="tankNos" value={n} defaultChecked={b.tankNos.includes(n)} className="size-5" /> {t("Water Tank {n}", { n })}
                    </label>
                  ))}
                </div>
              </fieldset>
            </ActionForm>
          ))}
        </div>
      )}
    </Card>
  );
}

/** The drums in the water tanks right now: curing started, not ended. */
async function InTank({ now }: { now: Date }) {
  const t = await getT();
  const rows = await prisma.curingLog.findMany({
    where: { curingEndAt: null, sentDate: null },
    include: { curingUnit: true, product: { select: { code: true } }, drum: { select: { party: true, coreItem: true, product: { select: { code: true } } } } },
    orderBy: { curingStartAt: "asc" },
  });
  const tank = (r: (typeof rows)[number]) => r.curingUnit?.name ?? r.chamberTankText ?? "–";
  rows.sort((a, b) => tank(a).localeCompare(tank(b)));
  return (
    <section aria-labelledby="in-tank" className="mb-6">
      <h2 id="in-tank" className="mb-2 text-base font-semibold text-slate-900">{t("In the tank now")}</h2>
      {rows.length ? (
        <Table>
          <thead>
            <tr><th>{t("Tank")}</th><th>{t("Drum no")}</th><th>{t("Lot no")}</th><th>{t("Party")}</th><th>{t("Item")}</th><th>{t("Length")}</th><th>{t("Compound")}</th><th>{t("In since")}</th><th>{t("Time in tank")}</th><th>{t("Planned end")}</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const end = r.plannedCuringHrs == null ? null : new Date(r.curingStartAt.getTime() + Number(r.plannedCuringHrs) * 3_600_000);
              return (
                <tr key={r.id}>
                  <td className="font-medium whitespace-nowrap">{tank(r)}</td>
                  <td>{r.drumId ? <Link href={`/drums/${r.drumId}`} className="font-medium text-blue-700 underline">{r.coreDrumNo}</Link> : r.coreDrumNo}</td>
                  <td>{r.lotNo ?? "–"}</td>
                  <td>{r.drum ? (r.drum.party ?? "–") : <DrumInfo drum={null} />}</td>
                  <td><Item name={r.productName ?? r.drum?.coreItem} code={(r.product ?? r.drum?.product)?.code} /></td>
                  <td className="whitespace-nowrap tabular-nums">{r.lengthM == null ? "–" : fmtKm(r.lengthM)}</td>
                  <td>{r.xlpeCompound ?? "–"}</td>
                  <td className="whitespace-nowrap">{fmtDateTime(r.curingStartAt)}</td>
                  <td className="whitespace-nowrap tabular-nums">{fmtDuration(hoursBetween(r.curingStartAt, now))}</td>
                  <td className={`whitespace-nowrap ${end && end <= now ? "font-medium text-red-800" : ""}`}>{end ? (end <= now ? t("{at} – over", { at: fmtDateTime(end) }) : fmtDateTime(end)) : "–"}</td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      ) : (
        <EmptyState>{t("No drum is in a tank right now.")}</EmptyState>
      )}
    </section>
  );
}

/** Every row of the plant's water tank log (Curing Sheet › Boiler Temp Log), newest first. */
async function TankLog({ sp }: { sp: SP }) {
  const t = await getT();
  const q = searchOf(sp);
  const page = pageOf(sp);
  const base: Prisma.BoilerTempLogWhereInput = q
    ? { OR: (["operator", "remarks", "shift", "fuel"] as const).map((k) => ({ [k]: { contains: q, mode: "insensitive" } })) }
    : {};
  const head = await facets(
    sp,
    // "shift" in the URL already means the shift picked in the entry form above.
    { shift: { header: t("Shift"), param: "logShift" }, fuel: { header: t("Boiler on") }, operator: { header: t("Operator") } },
    async (field, others) => (await prisma.boilerTempLog.groupBy({ by: [field], where: { AND: [base, ...(others as Prisma.BoilerTempLogWhereInput[])] }, _count: { _all: true } })).map((g) => ({ value: g[field], count: g._count._all })),
  );
  const where: Prisma.BoilerTempLogWhereInput = { AND: [base, ...(head.where as Prisma.BoilerTempLogWhereInput[])] };
  const [total, rows] = await Promise.all([
    prisma.boilerTempLog.count({ where }),
    prisma.boilerTempLog.findMany({ where, orderBy: [{ date: "desc" }, { time: "desc" }], skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE + 1 }), // one extra: the last row's gap needs the reading before it
  ]);
  const at = (r: { date: Date; time: string | null }) => {
    const [h, m] = (r.time ?? "").split(":").map(Number);
    return Number.isFinite(h) && Number.isFinite(m) ? r.date.getTime() + (h * 60 + m) * 60_000 : null;
  };
  /** Hours since the reading before this one (the next row down), or null when either time is missing or out of order. */
  const gap = (i: number) => {
    const a = at(rows[i]), b = rows[i + 1] && at(rows[i + 1]);
    return a != null && b != null && a >= b ? (a - b) / 3_600_000 : null;
  };
  // Which drum was in each tank when the reading was taken: the curing rows whose start–end covers the reading's time.
  const times = rows.slice(0, PAGE_SIZE).map(at).filter((v) => v != null).map((v) => istDayStart(new Date(v)).getTime());
  const curing = times.length
    ? await prisma.curingLog.findMany({
        // An open row that is already marked sent is old data with no end time, not a drum still in the tank.
        where: { chamberTankText: { startsWith: "Water Tank" }, curingStartAt: { lte: new Date(Math.max(...times)) }, OR: [{ curingEndAt: { gte: new Date(Math.min(...times)) } }, { curingEndAt: null, sentDate: null }] },
        select: { id: true, coreDrumNo: true, drumId: true, chamberTankText: true, curingStartAt: true, curingEndAt: true },
        orderBy: { curingStartAt: "asc" },
      })
    : [];
  const cell = (r: (typeof rows)[number], n: 1 | 2 | 3) => {
    const v = r[`tank${n}C`];
    const a = at(r);
    const when = a == null ? null : istDayStart(new Date(a));
    const inside = when ? curing.filter((c) => c.chamberTankText === `Water Tank ${n}` && c.curingStartAt <= when && (!c.curingEndAt || c.curingEndAt >= when)) : [];
    return (
      <td>
        <span className="tabular-nums">{v == null ? "–" : `${Number(v)}`}</span>
        <span className="block text-xs whitespace-nowrap text-slate-600">
          {inside.length
            ? inside.map((c, i) => (
                <span key={c.id}>
                  {i ? ", " : `${t("Drum")} `}
                  {c.drumId ? <Link href={`/drums/${c.drumId}`} className="font-medium text-blue-700 underline">{c.coreDrumNo}</Link> : <span className="font-medium text-slate-900">{c.coreDrumNo}</span>}
                </span>
              ))
            : t("No drum")}
        </span>
      </td>
    );
  };
  return (
    <section aria-labelledby="tank-log" className="mt-8">
      <h2 id="tank-log" className="mb-1 text-base font-semibold text-slate-900">{t("Boiler temp log")}</h2>
      <p className="mb-2 text-sm text-slate-600">{t("Water tank temperatures as logged by the boiler operators, with the drum that was in each tank at that time (from the curing log). Newest first.")}</p>
      <Table server={{ total, page, pageSize: PAGE_SIZE, q, filters: head.filters }}>
          <thead>
            <tr><th>{t("Date")}</th><th>{t("Time")}</th><th>{t("Since last reading")}</th><th>{t("Shift")}</th><th>{t("Tank 1 °C")}</th><th>{t("Tank 2 °C")}</th><th>{t("Tank 3 °C")}</th><th>{t("Boiler on")}</th><th>{t("Operator")}</th><th>{t("Remarks")}</th></tr>
          </thead>
          <tbody>
            {rows.slice(0, PAGE_SIZE).map((r, i) => (
              <tr key={r.id}>
                <td className="whitespace-nowrap">{fmtDateOnly(r.date)}</td>
                <td className="whitespace-nowrap tabular-nums">{r.time ?? "–"}</td>
                <td className="whitespace-nowrap tabular-nums">{gap(i) == null ? "–" : fmtDuration(gap(i))}</td>
                <td>{r.shift ?? "–"}</td>
                {cell(r, 1)}
                {cell(r, 2)}
                {cell(r, 3)}
                <td>{r.fuel ?? "–"}</td>
                <td className="whitespace-nowrap">{r.operator ?? "–"}</td>
                <td>{r.remarks ?? ""}</td>
              </tr>
            ))}
          </tbody>
      </Table>
    </section>
  );
}

export default async function BoilerPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [user, sp, t] = await Promise.all([viewer(), searchParams, getT()]);
  const now = new Date();
  const today = istDay(now);
  const days = Array.from({ length: DAYS }, (_, i) => new Date(today.getTime() - i * 86_400_000));

  const [shifts, boilers, readings] = await Promise.all([
    prisma.shiftDef.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" } }),
    prisma.boiler.findMany({ where: { active: true }, orderBy: { code: "asc" } }),
    prisma.boilerReading.findMany({ where: { date: { gte: days[DAYS - 1] } } }),
  ]);
  const tankLog = await tankRows(istDayStart(days[DAYS - 1]), now);
  if (!shifts.length || !boilers.length) {
    return (
      <>
        <PageHeader title={t("Boiler log")} />
        <InTank now={now} />
        <EmptyState>{t("No boilers or shifts are set up yet. Add them in Settings.")}</EmptyState>
        <TankLog sp={sp} />
      </>
    );
  }

  const cellKey = (boilerId: string, day: Date, shiftId: string) => `${boilerId}|${day.toISOString().slice(0, 10)}|${shiftId}`;
  const byCell = new Map(readings.map((r) => [cellKey(r.boilerId, r.date, r.shiftId), r]));
  const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");
  const running = currentShift(now, shifts);
  const date = parseDateOnly(one(sp.date)) ?? running?.day ?? today;
  const shiftId = shifts.find((s) => s.id === one(sp.shift))?.id ?? running?.shift.id ?? shifts[0].id;
  const boilerId = boilers.find((b) => b.id === one(sp.boiler))?.id ?? boilers[0].id;
  const dateStr = date.toISOString().slice(0, 10);
  const existing = byCell.get(cellKey(boilerId, date, shiftId));
  const reading = (r: { temperatureC: unknown; pressureBar: unknown }) =>
    [r.temperatureC != null && `${Number(r.temperatureC)} °C`, r.pressureBar != null && `${Number(r.pressureBar)} bar`].filter(Boolean).join(" · ");

  return (
    <>
      <PageHeader title={t("Boiler log")} sub={t("One reading for each boiler in each shift – entered here, or a tank reading in the Boiler Temp Log. A shift with neither turns red once it has ended.")} />
      {shifts.some((s) => !s.confirmed) && <Banner>{t("Shift timings are not confirmed by the plant yet. They can be changed in Settings.")}</Banner>}

      <InTank now={now} />

      <TankGaps rows={tankLog} boilers={boilers} from={istDayStart(days[DAYS - 1])} now={now} canEdit={can(user, "masters")} t={t} />

      {can(user, "boilerEntry") && (
        <Card title={t("Enter a reading")} className="mb-6">
          <div id="entry" className="scroll-mt-32">
            {/* Remount when another cell is tapped so the fields take that cell's values. */}
            <ActionForm key={`${dateStr}|${shiftId}|${boilerId}`} action={saveReading} submit={t(existing ? "Update reading" : "Save reading")}>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field id="date" label={t("Date")}>
                  <Input id="date" name="date" type="date" required max={today.toISOString().slice(0, 10)} defaultValue={dateStr} />
                </Field>
                <Field id="shiftId" label={t("Shift")}>
                  <Select id="shiftId" name="shiftId" required defaultValue={shiftId}>
                    {shifts.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.startTime}–{s.endTime})</option>)}
                  </Select>
                </Field>
                <Field id="boilerId" label={t("Boiler")}>
                  <Select id="boilerId" name="boilerId" required defaultValue={boilerId}>
                    {boilers.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </Select>
                </Field>
                <Field id="temperatureC" label={t("Temperature (°C)")}>
                  <Input id="temperatureC" name="temperatureC" type="number" inputMode="decimal" step="0.01" min="0" max="999" defaultValue={existing?.temperatureC?.toString() ?? ""} />
                </Field>
                <Field id="pressureBar" label={t("Pressure (bar)")}>
                  <Input id="pressureBar" name="pressureBar" type="number" inputMode="decimal" step="0.01" min="0" max="999" defaultValue={existing?.pressureBar?.toString() ?? ""} />
                </Field>
                <Field id="remarks" label={t("Remarks")}>
                  <Textarea id="remarks" name="remarks" defaultValue={existing?.remarks ?? ""} />
                </Field>
              </div>
              {existing && (
                <p className="mt-2 text-sm text-amber-900">
                  {t("A reading for this boiler and shift was entered {at} by {by}. Saving will replace it; the old values are kept in the history.", { at: fmtDateTime(existing.recordedAt), by: existing.recordedBy ?? "–" })}
                </p>
              )}
            </ActionForm>
          </div>
        </Card>
      )}

      <div className="grid gap-6">
        {boilers.map((b) => (
          <section key={b.id}>
            <h2 className="mb-2 text-base font-semibold text-slate-900">{t("{name} – last {n} days", { name: b.name, n: DAYS })}</h2>
            <Table>
              <thead>
                <tr><th>{t("Date")}</th>{shifts.map((s) => <th key={s.id}>{s.name}</th>)}</tr>
              </thead>
              <tbody>
                {days.map((day) => (
                  <tr key={day.getTime()}>
                    <td className="whitespace-nowrap">{fmtDateOnly(day)}</td>
                    {shifts.map((s) => {
                      const r = byCell.get(cellKey(b.id, day, s.id));
                      const w = shiftWindow(day, s);
                      const fromLog = !r && shiftCovered(tankLog, w.start, w.end, b.tankNos);
                      const [tone, text] = r
                        ? ["border-green-200 bg-green-50 text-green-800", `✓ ${reading(r) || t("Entered")}`]
                        : fromLog
                          ? ["border-green-200 bg-green-50 text-green-800", `✓ ${t("Tank log")}`]
                          : w.end <= now
                          ? ["border-red-200 bg-red-50 text-red-800 font-medium", t("Missing")]
                          : ["border-slate-200 bg-white text-slate-600", t(w.start <= now ? "Due this shift" : "Not due yet")];
                      return (
                        <td key={s.id}>
                          <Link
                            href={`/boiler?date=${day.toISOString().slice(0, 10)}&shift=${s.id}&boiler=${b.id}#entry`}
                            className={`flex min-h-11 min-w-28 items-center rounded-md border px-2 text-xs whitespace-nowrap ${tone}`}
                          >
                            {text}
                          </Link>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </Table>
          </section>
        ))}
      </div>
      <TankLog sp={sp} />
    </>
  );
}
