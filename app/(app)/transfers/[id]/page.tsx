// Print-friendly transfer requisition (guide 6.6).
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { can, viewer } from "@/lib/auth";
import { fmtDateTime, fmtKm, fmtM, toIstInput } from "@/lib/format";
import { Field, Input, LinkButton } from "@/components/ui";
import { ActionForm } from "@/components/action-form";
import { saveLorry } from "@/actions/transfer-card";
import { DrumInfo, StatusChip } from "@/components/ui/server";
import { PrintButton } from "@/components/transfers/print-button";
import { getT } from "@/lib/i18n";

export default async function RequisitionPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await viewer();
  const { id } = await params;
  const req = await prisma.requisition.findUnique({
    where: { id },
    include: { curingLogs: { include: { drum: { include: { line: true, product: { select: { code: true } } } } }, orderBy: { coreDrumNo: "asc" } } },
  });
  if (!req) notFound();
  const t = await getT();

  return (
    <div className="mx-auto max-w-3xl rounded-lg border border-slate-200 bg-white p-6 print:border-0 print:p-0">
      {/* The shell (top bar, navigation) is not part of the printed requisition. */}
      <style>{`@media print { header, nav, .no-print { display: none !important } main { padding: 0 !important } }`}</style>
      <div className="no-print mb-4 flex flex-wrap gap-2">
        <LinkButton href="/transfers" variant="secondary">{t("Back")}</LinkButton>
        <PrintButton />
      </div>

      <h1 className="text-xl font-semibold text-slate-900">{t("Transfer requisition {req}", { req: req.reqNo })}</h1>
      <p className="text-sm text-slate-600">Laser Power &amp; Infra · {t("Kharagpur → Polypark · cured and hot set passed drums")}</p>
      <dl className="my-4 grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">
        <div><dt className="text-xs text-slate-600">{t("Status")}</dt><dd><StatusChip status={req.status} /></dd></div>
        <div><dt className="text-xs text-slate-600">{t("Raised")}</dt><dd>{fmtDateTime(req.raisedAt)}</dd></div>
        <div><dt className="text-xs text-slate-600">{t("Raised by")}</dt><dd className="break-all">{req.raisedBy ?? "–"}</dd></div>
        <div><dt className="text-xs text-slate-600">{t("Dispatched")}</dt><dd>{fmtDateTime(req.dispatchedAt)}</dd></div>
        <div><dt className="text-xs text-slate-600">{t("Lorry no")}</dt><dd>{req.lorryNo ?? "–"}</dd></div>
        <div><dt className="text-xs text-slate-600">{t("Loading time")}</dt><dd>{fmtDateTime(req.loadingAt)}</dd></div>
      </dl>
      {/* Logistics fills these for the transfer card (MD guide v1 §8). */}
      {can(user, "transfer") && req.status !== "CANCELLED" && (
        <ActionForm action={saveLorry} submit={t("Save lorry details")} className="no-print mb-4 flex flex-wrap items-end gap-3">
          <input type="hidden" name="id" value={req.id} />
          <Field id="lorryNo" label={t("Lorry no")}><Input id="lorryNo" name="lorryNo" defaultValue={req.lorryNo ?? ""} placeholder="WB 23 A 1234" maxLength={20} /></Field>
          <Field id="loadingAt" label={t("Loading time")}><Input id="loadingAt" name="loadingAt" type="datetime-local" defaultValue={toIstInput(req.loadingAt)} /></Field>
        </ActionForm>
      )}

      {!req.curingLogs.length ? (
        <p className="rounded-md border border-dashed border-slate-300 p-6 text-center text-sm text-slate-600">
          {t(req.status === "CANCELLED" ? "No drums on this requisition – it was cancelled and its drums went back to the ready list." : "No drums on this requisition.")}
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm [&_td]:border [&_td]:border-slate-300 [&_td]:px-2 [&_td]:py-1.5 [&_th]:border [&_th]:border-slate-300 [&_th]:bg-slate-50 [&_th]:px-2 [&_th]:py-1.5 [&_th]:text-left">
            <thead>
              <tr><th>#</th><th>{t("Lot no")}</th><th>{t("Drum no")}</th><th>{t("Line")}</th><th>{t("Party / Item")}</th><th className="text-right">{t("Length")}</th></tr>
            </thead>
            <tbody>
              {req.curingLogs.map((l, i) => (
                <tr key={l.id}>
                  <td>{i + 1}</td>
                  <td>{l.lotNo ?? "–"}</td>
                  <td className="font-medium">{l.coreDrumNo}</td>
                  <td>{l.drum?.line.name ?? "–"}</td>
                  <td>
                    <DrumInfo drum={l.drum} />
                    {/* Not linked to a drum: the item typed on the curing row is still known. */}
                    {!l.drum && l.productName && <div>{l.productName}</div>}
                  </td>
                  <td className="text-right tabular-nums">{fmtM(l.lengthM ?? l.drum?.lengthM)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={5} className="text-right font-semibold">{t("Total")} · {t(req.curingLogs.length === 1 ? "{n} drum" : "{n} drums", { n: req.curingLogs.length })}</td>
                <td className="text-right font-semibold tabular-nums">{fmtKm(req.totalLengthM)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
