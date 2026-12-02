import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { can, viewer } from "@/lib/auth";
import { fmtDateOnly, fmtDateTime, fmtM, toIstInput } from "@/lib/format";
import { Banner, Card, EmptyState, PageHeader, Table } from "@/components/ui";
import { DrumInfo, StatusChip } from "@/components/ui/server";
import { NewDrumForm, SetTimeForm } from "@/components/unload/forms";
import { getT } from "@/lib/i18n";

export default async function UnloadPage() {
  const user = await viewer();
  const t = await getT();
  const mayEdit = can(user, "unloadEntry");
  const noTimeWhere = { unloadedAt: null, isCuringItem: true, line: { inScope: true } };
  const [lines, products, noTime, noTimeCount, recent] = await Promise.all([
    prisma.line.findMany({ where: { inScope: true, active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.product.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { name: true } }),
    prisma.drum.findMany({ where: noTimeWhere, include: { line: true, product: { select: { code: true } } }, orderBy: [{ unloadDate: "desc" }, { createdAt: "desc" }], take: 50 }),
    prisma.drum.count({ where: noTimeWhere }),
    prisma.drum.findMany({ where: { source: "MANUAL" }, include: { line: true, product: { select: { code: true } } }, orderBy: { createdAt: "desc" }, take: 20 }),
  ]);

  return (
    <>
      <PageHeader title={t("Unload entry")} sub={t("Add a drum by hand, or fill in a missing unload time")} />
      {!mayEdit && <Banner>{t("You can view this page. Only the curing and planning teams can add drums or set unload times.")}</Banner>}

      <div className="space-y-6">
        {mayEdit && (
          <Card title={t("New drum")}>
            <NewDrumForm lines={lines} products={products.map((p) => p.name)} now={toIstInput(new Date())} />
          </Card>
        )}

        <section>
          <h2 className="mb-2 text-sm font-semibold text-slate-900">
            {t("Drums with no unload time")}{noTimeCount > noTime.length && ` – ${t("latest {n} of {total}", { n: noTime.length, total: noTimeCount })}`}
          </h2>
          {noTime.length === 0 ? (
            <EmptyState>{t("Every drum has an unload time")}</EmptyState>
          ) : (
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
              {noTime.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
                  <div className="text-sm">
                    <Link href={`/drums/${d.id}`} className="font-semibold text-blue-700 underline">{t("Drum")} {d.drumNo}</Link>
                    <span className="text-slate-600"> · {d.line.name} · {fmtDateOnly(d.unloadDate)} · {t("Grid / ERP ID")} {d.gridEntryId}</span>
                    <div className="text-slate-600">{fmtM(d.lengthM)}</div>
                    <DrumInfo drum={d} />
                  </div>
                  {mayEdit && <SetTimeForm drumId={d.id} label={t("Unload time on {date} for drum {no}", { date: fmtDateOnly(d.unloadDate), no: d.drumNo })} />}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <h2 className="mb-2 text-sm font-semibold text-slate-900">{t("Recent manual entries")}</h2>
          {recent.length === 0 ? (
            <EmptyState>{t("No drums entered by hand yet")}</EmptyState>
          ) : (
            <Table>
              <thead>
                <tr><th>{t("Grid / ERP ID")}</th><th>{t("Drum no")}</th><th>{t("Line")}</th><th>{t("Unloaded")}</th><th>{t("Party / Item")}</th><th>{t("Length")}</th><th>{t("Status")}</th><th>{t("Entered by")}</th></tr>
              </thead>
              <tbody>
                {recent.map((d) => (
                  <tr key={d.id}>
                    <td><Link href={`/drums/${d.id}`} className="font-medium text-blue-700 underline">{d.gridEntryId}</Link></td>
                    <td>{d.drumNo}</td>
                    <td className="whitespace-nowrap">{d.line.name}</td>
                    <td className="whitespace-nowrap">{d.unloadedAt ? fmtDateTime(d.unloadedAt) : `${fmtDateOnly(d.unloadDate)} · ${t("time unknown")}`}</td>
                    <td><DrumInfo drum={d} /></td>
                    <td className="whitespace-nowrap">{fmtM(d.lengthM)}</td>
                    <td><StatusChip status={d.status} /></td>
                    <td>{d.enteredBy ?? "–"}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </section>
      </div>
    </>
  );
}
