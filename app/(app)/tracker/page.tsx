// Missing Drum Tracker (guide 6.2, 3.8). Auto columns are read-only; Reason / Remarks / MD Remarks save inline.
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { viewer } from "@/lib/auth";
import { fmtDateOnly, fmtDateTime, fmtDuration, fmtM, hoursBetween, parseDateOnly } from "@/lib/format";
import { Button, Chip, Field, Input, PageHeader, Select, Table } from "@/components/ui";
import { StatusChip } from "@/components/ui/server";
import { one, qs } from "@/components/drums/shared";
import { PAGE_SIZE, facets, pageOf, searchOf, type SP } from "@/lib/table";
import { Item } from "../drums/item";
import { TrackerEdit } from "@/components/tracker/edit";
import { REASONS, mayEditTracker, trackId, type TrackerField } from "@/lib/tracker";
import { getT } from "@/lib/i18n";

const TABS: { key: string; label: string; where: Prisma.MissingDrumTrackerWhereInput }[] = [
  { key: "open", label: "Open (Missing)", where: { status: "MISSING" } },
  { key: "late", label: "Late", where: { status: "LATE" } },
  { key: "data-error", label: "Data error", where: { status: "DATA_ERROR" } },
  { key: "closed", label: "Closed", where: { closedAt: { not: null } } },
  { key: "all", label: "All", where: {} },
];

export default async function TrackerPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await viewer();
  const sp = await searchParams;
  const t = await getT();
  const tab = TABS.find((x) => x.key === one(sp.tab)) ?? TABS[0];
  const line = one(sp.line);
  const from = one(sp.from);
  const to = one(sp.to);
  const reasonStr = one(sp.reason);
  const reason = reasonStr && reasonStr in REASONS ? (reasonStr as keyof typeof REASONS) : undefined;
  const levelStr = one(sp.level);
  const level = levelStr && /^\d+$/.test(levelStr) ? Number(levelStr) : undefined;
  const page = pageOf(sp);
  const q = searchOf(sp);
  const fromDate = parseDateOnly(from);
  const toDate = parseDateOnly(to);
  const filters = { line, from: fromDate ? from : undefined, to: toDate ? to : undefined, reason, level };

  const base: Prisma.MissingDrumTrackerWhereInput = {
    drum: {
      isCuringItem: true,
      line: { inScope: true, ...(line && { code: line }) },
      ...((fromDate || toDate) && { unloadDate: { ...(fromDate && { gte: fromDate }), ...(toDate && { lte: toDate }) } }),
    },
    ...(reason && { reason }),
    ...(level !== undefined && { escalationLevel: level }),
    ...(q && {
      OR: [
        { drum: { drumNo: { contains: q, mode: "insensitive" } } },
        { drum: { gridEntryId: { contains: q, mode: "insensitive" } } },
        { drum: { coreItem: { contains: q, mode: "insensitive" } } },
        { drum: { party: { contains: q, mode: "insensitive" } } },
        { remarks: { contains: q, mode: "insensitive" } },
        { mdRemarks: { contains: q, mode: "insensitive" } },
      ],
    }),
  };
  // Party and Item are the drum's. A drum has at most one tracker row, so counting drums counts rows.
  const head = await facets(
    sp,
    { party: { header: t("Party"), on: "drum" }, coreItem: { header: t("Item"), on: "drum" } },
    async (field, others) =>
      (await prisma.drum.groupBy({ by: [field], where: { tracker: { is: { AND: [base, tab.where, ...(others as Prisma.MissingDrumTrackerWhereInput[])] } } }, _count: { _all: true } })).map((g) => ({ value: g[field], count: g._count._all })),
  );
  const whereOf = (w: Prisma.MissingDrumTrackerWhereInput): Prisma.MissingDrumTrackerWhereInput => ({ AND: [base, w, ...(head.where as Prisma.MissingDrumTrackerWhereInput[])] });
  const where = whereOf(tab.where);

  const [lines, counts, rows] = await Promise.all([
    prisma.line.findMany({ where: { inScope: true }, orderBy: { name: "asc" } }),
    Promise.all(TABS.map((x) => prisma.missingDrumTracker.count({ where: whereOf(x.where) }))),
    prisma.missingDrumTracker.findMany({
      where,
      // Open rows: most overdue first.
      orderBy: tab.key === "open" ? [{ drum: { unloadedAt: "asc" } }, { trackNo: "asc" }] : { trackNo: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { drum: { include: { line: true, product: { select: { code: true } } } }, curingLog: { select: { lotNo: true, cycleNo: true } } },
    }),
  ]);
  const total = counts[TABS.indexOf(tab)];
  const now = new Date();

  const manual = (row: (typeof rows)[number], field: TrackerField, label: string) => {
    const value = row[field] ?? "";
    if (!mayEditTracker(user, field, row.closedAt != null)) return field === "reason" && row.reason ? t(REASONS[row.reason]) : value || "–";
    return <TrackerEdit id={row.id} field={field} value={value} label={t("{field} for {id}", { field: t(label), id: trackId(row.trackNo) })} />;
  };

  return (
    <>
      <PageHeader title={t("Missing Drum Tracker")} sub={t("Permanent record. Rows are closed, never deleted.")} />

      <nav aria-label={t("Status")} className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3 md:gap-3 lg:grid-cols-5">
        {TABS.map((x, i) => {
          // The Data error tile is red while it has rows: those need a person.
          const bad = x.key === "data-error" && counts[i] > 0;
          return (
            <Link
              key={x.key}
              href={`/tracker${qs({ ...filters, tab: x.key })}`}
              aria-current={x === tab ? "page" : undefined}
              className={`flex min-h-11 flex-col gap-1 rounded-lg border p-3 transition-colors focus-visible:outline-2 focus-visible:outline-blue-700 md:p-4 ${bad ? "border-red-300 bg-red-50" : "border-slate-200 bg-white hover:border-slate-400"} ${x === tab ? "ring-2 ring-blue-700" : ""}`}
            >
              <span className={`text-xs font-medium ${bad ? "text-red-800" : "text-slate-600"}`}>{t(x.label)}</span>
              <span className={`font-(family-name:--font-outfit) text-3xl leading-9 font-bold tabular-nums ${bad ? "text-red-600" : "text-slate-900"}`}>{counts[i]}</span>
            </Link>
          );
        })}
      </nav>

      <form method="get" className="mb-4 grid grid-cols-2 items-end gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm md:grid-cols-6">
        <input type="hidden" name="tab" value={tab.key} />
        {q && <input type="hidden" name="q" value={q} />}
        <Field id="f-line" label={t("Line")}>
          <Select id="f-line" name="line" defaultValue={line ?? ""}>
            <option value="">{t("All lines")}</option>
            {lines.map((l) => (
              <option key={l.id} value={l.code}>{l.name}</option>
            ))}
          </Select>
        </Field>
        <Field id="f-reason" label={t("Reason")}>
          <Select id="f-reason" name="reason" defaultValue={reason ?? ""}>
            <option value="">{t("Any")}</option>
            {Object.entries(REASONS).map(([k, text]) => (
              <option key={k} value={k}>{t(text)}</option>
            ))}
          </Select>
        </Field>
        <Field id="f-from" label={t("Unloaded from")}>
          <Input id="f-from" name="from" type="date" defaultValue={filters.from} />
        </Field>
        <Field id="f-to" label={t("Unloaded to")}>
          <Input id="f-to" name="to" type="date" defaultValue={filters.to} />
        </Field>
        <Field id="f-level" label={t("Escalation level")}>
          <Input id="f-level" name="level" type="number" min={0} inputMode="numeric" defaultValue={level} />
        </Field>
        <Button type="submit" variant="secondary">{t("Show")}</Button>
      </form>

      <Table server={{ total, page, pageSize: PAGE_SIZE, q, filters: head.filters }}>
          <thead>
            <tr>
              <th>{t("Track ID")}</th>
              <th>{t("Grid / ERP ID")}</th>
              <th>{t("Line")}</th>
              <th>{t("Drum no")}</th>
              <th>{t("Party")}</th>
              <th>{t("Item")}</th>
              <th>{t("Prod order")}</th>
              <th>{t("Length")}</th>
              <th>{t("Unloaded at")}</th>
              <th>{t("Hours since unload")}</th>
              <th>{t("Status")}</th>
              <th>{t("Curing row")}</th>
              <th>{t("Curing start")}</th>
              <th>{t("Hours late")}</th>
              <th>{t("Level")}</th>
              <th>{t("Last alert")}</th>
              <th>{t("Closed on")}</th>
              <th>{t("Reason")}</th>
              <th>{t("Remarks")}</th>
              <th>{t("MD Remarks")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>
                  <Link href={`/drums/${r.drumId}`} className="inline-flex min-h-11 items-center font-medium whitespace-nowrap text-blue-700 underline">
                    {trackId(r.trackNo)}
                  </Link>
                </td>
                <td>{r.drum.gridEntryId}</td>
                <td className="whitespace-nowrap">{r.drum.line.name}</td>
                <td className="font-medium">{r.drum.drumNo}</td>
                <td>{r.drum.party ?? "–"}</td>
                <td><Item name={r.drum.coreItem} code={r.drum.product?.code} /></td>
                <td>{r.drum.prodOrders.join(", ") || "–"}</td>
                <td className="whitespace-nowrap tabular-nums">{fmtM(r.drum.lengthM)}</td>
                <td className="whitespace-nowrap">{r.drum.unloadedAt ? fmtDateTime(r.drum.unloadedAt) : fmtDateOnly(r.drum.unloadDate)}</td>
                <td className="whitespace-nowrap tabular-nums">
                  {!r.drum.unloadedAt ? <Chip>{t("time unknown")}</Chip> : r.closedAt ? "–" : fmtDuration(hoursBetween(r.drum.unloadedAt, now))}
                </td>
                <td><StatusChip status={r.status} /></td>
                <td className="whitespace-nowrap">{r.curingLog ? (r.curingLog.lotNo ?? t("Cycle {n}", { n: r.curingLog.cycleNo })) : "–"}</td>
                <td className="whitespace-nowrap">{fmtDateTime(r.curingStartAt)}</td>
                <td className="whitespace-nowrap tabular-nums">{fmtDuration(r.hoursLate)}</td>
                <td className="tabular-nums">{r.escalationLevel}</td>
                <td className="whitespace-nowrap">{fmtDateTime(r.lastAlertAt)}</td>
                <td className="whitespace-nowrap">{fmtDateTime(r.closedAt)}</td>
                <td>{manual(r, "reason", "Reason")}</td>
                <td>{manual(r, "remarks", "Remarks")}</td>
                <td>{manual(r, "mdRemarks", "MD Remarks")}</td>
              </tr>
            ))}
          </tbody>
      </Table>
    </>
  );
}
