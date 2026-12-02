import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { can, viewer } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { logScope } from "@/lib/scope";
import { checkEntry } from "@/services/sheet-import";
import { fmtDateTime, fmtM } from "@/lib/format";
import { Chip, EmptyState, LinkButton, PageHeader, STATUS, Table } from "@/components/ui";
import { DrumInfo, StatusChip } from "@/components/ui/server";
import { PAGE_SIZE, facets, pageOf, searchOf, type SP } from "@/lib/table";
import { TestResult } from "@/generated/prisma/enums";
import type { Prisma } from "@/generated/prisma/client";
import { getLang, getT, pick } from "@/lib/i18n";

const QUEUE_MAX = 100;
const pct = (v: unknown) => (v == null ? null : Number(v));

export default async function TestsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const [sp, t, lang] = await Promise.all([searchParams, getT(), getLang()]);
  const q = searchOf(sp);
  const page = pageOf(sp);
  // Search box of the Results table. The column-header filters are added on top (AND).
  const base: Prisma.HotSetTestWhereInput = q
    ? { OR: [{ lotNo: { contains: q, mode: "insensitive" } }, { testedBy: { contains: q, mode: "insensitive" } }, { curingLog: { coreDrumNo: { contains: q, mode: "insensitive" } } }] }
    : {};
  const head = await facets(
    sp,
    {
      result: { header: t("Result"), label: (v) => (STATUS[v] ? pick(STATUS[v].label, lang) : v), values: Object.keys(TestResult) },
      lotNo: { header: t("Lot no") },
      sampleEnd: { header: t("Sample end") },
      testType: { header: t("Test type") },
      testedBy: { header: t("Tested by") },
    },
    async (field, others) => (await prisma.hotSetTest.groupBy({ by: [field], where: { AND: [base, ...(others as Prisma.HotSetTestWhereInput[])] }, _count: { _all: true } })).map((g) => ({ value: g[field], count: g._count._all })),
  );
  const where: Prisma.HotSetTestWhereInput = { AND: [base, ...(head.where as Prisma.HotSetTestWhereInput[])] };

  const user = await viewer();
  const mayWrite = can(user, "testEntry");
  const drum = { include: { product: { select: { code: true } }, curingLogs: { select: { cycleNo: true } } } } as const;
  const [settings, dueAll, recent, total] = await Promise.all([
    getSettings(),
    // Same drums as the Overview's Awaiting test + Test overdue: in scope (lib/scope.ts), not sent, latest cycle (filtered below).
    prisma.curingLog.findMany({
      where: { ...logScope(), curingEndAt: { not: null }, testResult: null, sentDate: null, hotSetTests: { none: {} } },
      include: { drum },
      orderBy: [{ testDueAt: { sort: "asc", nulls: "last" } }, { curingEndAt: "asc" }],
      take: QUEUE_MAX,
    }),
    prisma.hotSetTest.findMany({ where, include: { curingLog: { include: { drum } } }, orderBy: { testedAt: "desc" }, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
    prisma.hotSetTest.count({ where }),
  ]);
  const due = dueAll.filter((r) => !r.drum?.curingLogs.some((c) => c.cycleNo > r.cycleNo));
  const now = new Date();
  const overdueFrom = now.getTime() - settings.testOverdueGraceHours * 3_600_000;

  return (
    <>
      <PageHeader title={t("Hot set test")} sub={t("Drums out of curing that still need a result, most urgent first")} />

      <section className="mb-6">
        <h2 className="mb-3 text-lg font-semibold text-slate-900">{t("Tests due")} ({due.length}){dueAll.length === QUEUE_MAX && ` – ${t("first {n}", { n: QUEUE_MAX })}`}</h2>
        {due.length === 0 ? (
          <EmptyState>{t("No tests due right now")}</EmptyState>
        ) : (
          // One card per drum waiting for its result (the same fields the list had).
          <ul className="grid gap-3 md:grid-cols-2 md:gap-4 xl:grid-cols-3">
            {due.map((r) => {
              const overdue = r.testDueAt != null && r.testDueAt.getTime() < overdueFrom;
              return (
                <li key={r.id} className={`flex flex-col justify-between gap-3 rounded-lg border bg-white p-4 shadow-sm ${overdue ? "border-red-300" : "border-slate-200"}`}>
                  <div className="flex flex-col gap-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-sm font-medium text-slate-900">
                        {t("Lot no")} {r.lotNo ?? "–"} · {t("Drum no")} {r.drumId ? <Link href={`/drums/${r.drumId}`} className="text-blue-700 underline">{r.coreDrumNo}</Link> : r.coreDrumNo}
                      </span>
                      {overdue ? <Chip tone="red">{t("Test overdue")}</Chip>
                        : r.testDueAt && r.testDueAt <= now ? <Chip tone="amber">{t("Due now")}</Chip>
                        : r.testDueAt ? <Chip>{t("Not due yet")}</Chip>
                        : <Chip tone="red">{t("No recipe")}</Chip>}
                    </div>
                    <DrumInfo drum={r.drum ?? null} />
                    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 font-mono text-xs text-slate-600">
                      <dt>{t("Test due")}</dt><dd className="text-right font-medium text-slate-900">{fmtDateTime(r.testDueAt)}</dd>
                      <dt>{t("Curing ended")}</dt><dd className="text-right">{fmtDateTime(r.curingEndAt)}</dd>
                      <dt>{t("Length")}</dt><dd className="text-right">{fmtM(r.lengthM)}</dd>
                    </dl>
                  </div>
                  {mayWrite && <LinkButton href={`/tests/new?log=${r.id}`} className="w-full">{t("Enter result")}</LinkButton>}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">{t("Results")} ({total})</h2>
        <Table server={{ total, page, pageSize: PAGE_SIZE, q, filters: head.filters }}>
            <thead>
              <tr><th>{t("Tested")}</th><th>{t("Result")}</th><th>{t("Lot no")}</th><th>{t("Drum no")}</th><th>{t("Party / Item")}</th><th>{t("Sample end")}</th><th>{t("Test type")}</th><th>{t("Hot set %")}</th><th>{t("Permanent set %")}</th><th>{t("Tested by")}</th></tr>
            </thead>
            <tbody>
              {recent.map((x) => (
                <tr key={x.id}>
                  <td className="whitespace-nowrap">{fmtDateTime(x.testedAt)}</td>
                  <td className="whitespace-nowrap">
                    <StatusChip status={x.result} />
                    {checkEntry(x.result, pct(x.hotSetPct), pct(x.permanentSetPct)) && (
                      <span className="ml-1" title={t("The result as entered does not match the readings (limits: hot set 175 %, permanent set 15 %). Ask Suvajit to confirm.")}><Chip tone="amber">{t("Check entry")}</Chip></span>
                    )}
                  </td>
                  <td>{x.lotNo ?? "–"}</td>
                  <td>{x.drumId ? <Link href={`/drums/${x.drumId}`} className="font-medium text-blue-700 underline">{x.curingLog.coreDrumNo}</Link> : x.curingLog.coreDrumNo}</td>
                  <td><DrumInfo drum={x.curingLog.drum ?? null} /></td>
                  <td>{x.sampleEnd ?? "–"}</td>
                  <td>{x.testType ?? "–"}</td>
                  <td>{x.hotSetPct?.toString() ?? "–"}</td>
                  <td>{x.permanentSetPct?.toString() ?? "–"}</td>
                  <td>{x.testedBy ?? "–"}</td>
                </tr>
              ))}
            </tbody>
        </Table>
      </section>
    </>
  );
}
