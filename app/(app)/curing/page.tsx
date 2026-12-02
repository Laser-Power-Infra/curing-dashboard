import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { can, viewer } from "@/lib/auth";
import { fmtDateTime, fmtDuration, istDayStart, parseDateOnly } from "@/lib/format";
import { Item } from "../drums/item";
import { Button, Field, Input, LinkButton, PageHeader, STATUS, Select, Table } from "@/components/ui";
import { DrumInfo, StatusChip } from "@/components/ui/server";
import { PAGE_SIZE, facets, pageOf, searchOf } from "@/lib/table";
import { DrumStatus, TestResult, TimeCheck } from "@/generated/prisma/enums";
import type { Prisma } from "@/generated/prisma/client";
import { getLang, getT, pick } from "@/lib/i18n";

export default async function CuringPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [user, t, lang] = await Promise.all([viewer(), getT(), getLang()]);
  const mayWrite = can(user, "curingEntry");
  const sp = await searchParams;
  const one = (k: string) => (typeof sp[k] === "string" ? sp[k] : "");
  const line = one("line");
  const from = parseDateOnly(one("from"));
  const to = parseDateOnly(one("to"));
  const q = searchOf(sp);
  const page = pageOf(sp);

  // Form filters and the search box. The column-header filters are added on top (AND).
  const base: Prisma.CuringLogWhereInput = {};
  if (line) base.drum = { lineId: line };
  if (from || to)
    base.curingStartAt = {
      gte: from ? istDayStart(from) : undefined,
      lt: to ? new Date(istDayStart(to).getTime() + 86_400_000) : undefined,
    };
  if (q)
    base.OR = [
      ...(["lotNo", "coreDrumNo", "xlpeCompound", "productName", "chamberTankText"] as const).map((k) => ({ [k]: { contains: q, mode: "insensitive" } })),
      ...(["party", "coreItem"] as const).map((k) => ({ drum: { [k]: { contains: q, mode: "insensitive" } } })),
    ];

  const label = (v: string) => (STATUS[v] ? pick(STATUS[v].label, lang) : v);
  const head = await facets(
    sp,
    {
      lotNo: { header: t("Lot no") },
      coreDrumNo: { header: t("Drum no") },
      party: { header: t("Party"), on: "drum" },
      productName: { header: t("Item") },
      cycleNo: { header: t("Cycle"), int: true },
      xlpeCompound: { header: t("Compound") },
      timeCheck: { header: t("Time check"), label, values: Object.keys(TimeCheck) },
      testResult: { header: t("Result"), label, values: Object.keys(TestResult) },
      lotStatus: { header: t("Status"), param: "status", label, values: Object.keys(DrumStatus) },
    },
    async (field, others) =>
      field === "party"
        ? // shortcut: Party is the drum's, so this counts drums, not rows (a re-cured drum counts once); count rows if that matters.
          (await prisma.drum.groupBy({ by: ["party"], where: { curingLogs: { some: { AND: [base, ...(others as Prisma.CuringLogWhereInput[])] } } }, _count: { _all: true } })).map((g) => ({ value: g.party, count: g._count._all }))
        : (await prisma.curingLog.groupBy({ by: [field], where: { AND: [base, ...(others as Prisma.CuringLogWhereInput[])] }, _count: { _all: true } })).map((g) => ({ value: g[field], count: g._count._all })),
  );
  const where: Prisma.CuringLogWhereInput = { AND: [base, ...(head.where as Prisma.CuringLogWhereInput[])] };

  const [lines, total, rows] = await Promise.all([
    prisma.line.findMany({ where: { inScope: true }, orderBy: { name: "asc" } }),
    prisma.curingLog.count({ where }),
    prisma.curingLog.findMany({ where, include: { curingUnit: true, product: { select: { code: true } }, drum: { select: { party: true, coreItem: true, product: { select: { code: true } } } } }, orderBy: { curingStartAt: "desc" }, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
  ]);
  return (
    <>
      <PageHeader title={t("Curing log")} sub={t(total === 1 ? "{n} entry" : "{n} entries", { n: total })}>
        {mayWrite && <LinkButton href="/curing/new">{t("New curing entry")}</LinkButton>}
      </PageHeader>

      <form method="get" className="mb-4 grid grid-cols-2 items-end gap-3 sm:grid-cols-4">
        <Field id="line" label={t("Line")}>
          <Select id="line" name="line" defaultValue={line}>
            <option value="">{t("All lines")}</option>
            {lines.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </Select>
        </Field>
        <Field id="from" label={t("Started from")}>
          <Input id="from" name="from" type="date" defaultValue={one("from")} />
        </Field>
        <Field id="to" label={t("Started to")}>
          <Input id="to" name="to" type="date" defaultValue={one("to")} />
        </Field>
        <div className="col-span-2 flex gap-2 sm:col-span-1">
          <Button variant="secondary">{t("Apply")}</Button>
          <LinkButton variant="secondary" href="/curing">{t("Clear")}</LinkButton>
        </div>
      </form>

      <Table server={{ total, page, pageSize: PAGE_SIZE, q, filters: head.filters }}>
          <thead>
            <tr>
              <th>{t("Lot no")}</th><th>{t("Drum no")}</th><th>{t("Party")}</th><th>{t("Item")}</th><th>{t("Cycle")}</th><th>{t("Tank")}</th><th>{t("Compound")}</th><th>{t("Start")}</th><th>{t("End")}</th>
              <th>{t("Planned / actual")}</th><th>{t("Deviation")}</th><th>{t("Time check")}</th><th>{t("Test due")}</th><th>{t("Result")}</th><th>{t("Status")}</th><th></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>{r.lotNo ?? "–"}</td>
                <td>
                  {r.drumId ? <Link href={`/drums/${r.drumId}`} className="font-medium text-blue-700 underline">{r.coreDrumNo}</Link> : r.coreDrumNo}
                </td>
                <td>{r.drum ? (r.drum.party ?? "–") : <DrumInfo drum={null} />}</td>
                <td><Item name={r.productName ?? r.drum?.coreItem} code={(r.product ?? r.drum?.product)?.code} /></td>
                <td>{r.cycleNo}</td>
                <td className="whitespace-nowrap">{r.curingUnit?.name ?? r.chamberTankText ?? "–"}</td>
                <td>{r.xlpeCompound ?? "–"}</td>
                <td className="whitespace-nowrap">{fmtDateTime(r.curingStartAt)}</td>
                <td className="whitespace-nowrap">{fmtDateTime(r.curingEndAt)}</td>
                <td className="whitespace-nowrap">{fmtDuration(r.plannedCuringHrs)} / {fmtDuration(r.actualCuringHrs)}</td>
                <td className="whitespace-nowrap">{fmtDuration(r.hoursDeviation)}</td>
                <td><StatusChip status={r.timeCheck} /></td>
                <td className="whitespace-nowrap">{fmtDateTime(r.testDueAt)}</td>
                <td><StatusChip status={r.testResult} /></td>
                <td><StatusChip status={r.lotStatus} /></td>
                <td>{mayWrite && !r.curingEndAt && <LinkButton variant="secondary" href={`/curing/${r.id}/end`} className="whitespace-nowrap">{t("End curing")}</LinkButton>}</td>
              </tr>
            ))}
          </tbody>
      </Table>
    </>
  );
}
