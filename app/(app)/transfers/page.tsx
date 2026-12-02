// Ready to Send / Transfers (guide 6.6, rules 5.6 and 5.7).
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { can, viewer } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { logScope } from "@/lib/scope";
import { fmtDate, fmtDateTime, fmtDuration, fmtKm, fmtM, hoursBetween } from "@/lib/format";
import { Card, Chip, EmptyState, LinkButton, PageHeader, Table, type Tone } from "@/components/ui";
import { DrumInfo, StatusChip } from "@/components/ui/server";
import { ActionForm } from "@/components/action-form";
import { cancelRequisition, markDispatched, raiseRequisition } from "@/actions/transfers";
import { getT } from "@/lib/i18n";

const HOLD_REASON = "Failed hot set – must be re-cured and pass before it can be sent";

export default async function TransfersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [user, settings, sp, t] = await Promise.all([viewer(), getSettings(), searchParams, getT()]);
  const mayTransfer = can(user, "transfer");
  const now = new Date();
  // Same drums as the Overview: in-scope curing items (lib/scope.ts), latest curing cycle only.
  const scope = logScope();
  const drum = { include: { line: true, product: { select: { code: true } }, curingLogs: { select: { cycleNo: true } } } } as const;
  const latest = (r: { cycleNo: number; drum: { curingLogs: { cycleNo: number }[] } | null }) => !r.drum?.curingLogs.some((c) => c.cycleNo > r.cycleNo);

  const [passedAll, failed, open, sent] = await Promise.all([
    // shortcut: the whole ready list is loaded and sorted here because "passed at" lives on the test row; page it if it ever grows past a few hundred drums.
    prisma.curingLog.findMany({
      where: { ...scope, testResult: "PASS", sentDate: null, requisitionId: null },
      include: { drum, hotSetTests: { where: { result: "PASS" }, orderBy: { testedAt: "desc" }, take: 1 } },
    }),
    prisma.curingLog.findMany({
      where: { ...scope, testResult: "FAIL", sentDate: null },
      include: { drum },
      orderBy: { curingStartAt: "asc" },
    }),
    prisma.requisition.findMany({ where: { status: "RAISED" }, include: { curingLogs: { include: { drum } } }, orderBy: { raisedAt: "asc" } }),
    // By sent date, not by requisition: drums marked sent in the sheet have no requisition here.
    prisma.curingLog.findMany({ where: { ...scope, sentDate: { not: null } }, include: { drum, requisition: { select: { id: true, reqNo: true } } }, orderBy: { sentDate: "desc" }, take: 20 }),
  ]);

  const buckets = settings.ageingBucketsHours;
  const bucketLabel = (i: number) => (i === buckets.length ? `> ${buckets[i - 1]} h` : `${i ? buckets[i - 1] : 0}–${buckets[i]} h`);
  const bucketTone = (i: number): Tone => (i === 0 ? "green" : i === buckets.length ? "red" : "amber");
  const len = (r: { lengthM: unknown; drum: { lengthM: unknown } | null }) => Number(r.lengthM ?? r.drum?.lengthM ?? 0);

  const ready = passedAll
    .filter(latest)
    .map((r) => {
      const passedAt = r.hotSetTests[0]?.testedAt ?? r.curingEndAt ?? r.createdAt;
      const age = hoursBetween(passedAt, now);
      const bucket = buckets.findIndex((b) => age < b);
      return { ...r, passedAt, age, bucket: bucket === -1 ? buckets.length : bucket };
    })
    .sort((a, b) => a.passedAt.getTime() - b.passedAt.getTime());
  const ageFilter = typeof sp.age === "string" && sp.age !== "" ? Number(sp.age) : null;
  const shown = ageFilter == null ? ready : ready.filter((r) => r.bucket === ageFilter);
  // A failed cycle that already has a re-cure after it is no longer the drum's latest result.
  const onHold = failed.filter(latest);

  const readyRows = shown.map((r) => (
    <tr key={r.id}>
      {mayTransfer && (
        <td>
          <label className="flex min-h-11 min-w-11 items-center justify-center">
            <input type="checkbox" name="ids" value={r.id} className="size-5" />
            <span className="sr-only">{t("Select drum {no}", { no: r.coreDrumNo })}</span>
          </label>
        </td>
      )}
      <td>{r.lotNo ?? "–"}</td>
      <td className="font-medium">{r.drumId ? <Link href={`/drums/${r.drumId}`} className="underline">{r.coreDrumNo}</Link> : r.coreDrumNo}</td>
      <td><DrumInfo drum={r.drum ?? null} /></td>
      <td>{r.drum?.line.name ?? "–"}</td>
      <td className="text-right tabular-nums">{fmtM(len(r))}</td>
      <td className="whitespace-nowrap">{fmtDateTime(r.passedAt)}</td>
      <td className="whitespace-nowrap"><Chip tone={bucketTone(r.bucket)}>{bucketLabel(r.bucket)}</Chip> <span className="text-xs text-slate-600">{fmtDuration(r.age)}</span></td>
    </tr>
  ));
  const readyTable = (
    <Table>
      <thead>
        <tr>{mayTransfer && <th>{t("Send")}</th>}<th>{t("Lot no")}</th><th>{t("Drum no")}</th><th>{t("Party / Item")}</th><th>{t("Line")}</th><th className="text-right">{t("Length")}</th><th>{t("Passed at")}</th><th>{t("Waiting since pass")}</th></tr>
      </thead>
      <tbody>{readyRows}</tbody>
    </Table>
  );

  return (
    <>
      <PageHeader title={t("Ready to send")} sub={t("Drums that passed the hot set test and are waiting to go from Kharagpur to Polypark. Oldest first.")} />

      <Card className="mb-4">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Link href="/transfers" className="flex min-h-11 items-center gap-2 font-semibold text-slate-900 underline">
            {t(ready.length === 1 ? "{n} drum" : "{n} drums", { n: ready.length })} · {fmtKm(ready.reduce((s, r) => s + len(r), 0))}
          </Link>
          {[...buckets, null].map((_, i) => (
            <Link key={i} href={`/transfers?age=${i}`} aria-current={ageFilter === i ? "true" : undefined} className={`flex min-h-11 items-center gap-1 rounded-md px-2 ${ageFilter === i ? "bg-slate-100" : ""}`}>
              <Chip tone={bucketTone(i)}>{bucketLabel(i)}</Chip>
              <span className="tabular-nums underline">{ready.filter((r) => r.bucket === i).length}</span>
            </Link>
          ))}
        </div>
      </Card>

      {!shown.length ? (
        <EmptyState>{t(ready.length ? "No drums in this age group." : "No passed drums are waiting to be sent right now.")}</EmptyState>
      ) : mayTransfer ? (
        <ActionForm reset action={raiseRequisition} submit={t("Raise requisition")} confirm={t("Raise a transfer requisition for the ticked drums?")}>
          {readyTable}
        </ActionForm>
      ) : (
        readyTable
      )}

      <h2 className="mt-8 mb-2 text-base font-semibold text-slate-900">{t("On hold – cannot be sent")}</h2>
      {!onHold.length ? (
        <EmptyState>{t("No failed drums on hold.")}</EmptyState>
      ) : (
        <Table>
          <thead>
            <tr><th>{t("Lot no")}</th><th>{t("Drum no")}</th><th>{t("Party / Item")}</th><th>{t("Line")}</th><th className="text-right">{t("Length")}</th><th>{t("Status")}</th><th>{t("Why it cannot be sent")}</th></tr>
          </thead>
          <tbody>
            {onHold.map((r) => (
              <tr key={r.id} title={t(HOLD_REASON)}>
                <td>{r.lotNo ?? "–"}</td>
                <td className="font-medium">{r.drumId ? <Link href={`/drums/${r.drumId}`} className="underline">{r.coreDrumNo}</Link> : r.coreDrumNo}</td>
                <td><DrumInfo drum={r.drum ?? null} /></td>
                <td>{r.drum?.line.name ?? "–"}</td>
                <td className="text-right tabular-nums">{fmtM(len(r))}</td>
                <td><StatusChip status="FAILED" /></td>
                <td className="min-w-56 text-slate-700">{t(HOLD_REASON)}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}

      <h2 className="mt-8 mb-2 text-base font-semibold text-slate-900">{t("Open requisitions")}</h2>
      {!open.length ? (
        <EmptyState>{t("No open requisitions.")}</EmptyState>
      ) : (
        <div className="grid gap-4">
          {open.map((q) => (
            <Card key={q.id} title={<>{q.reqNo} <StatusChip status={q.status} /></>}>
              <p className="mb-2 text-sm text-slate-600">
                {t("Raised {at} by {by}", { at: fmtDateTime(q.raisedAt), by: q.raisedBy ?? "–" })} · {t(q.curingLogs.length === 1 ? "{n} drum" : "{n} drums", { n: q.curingLogs.length })} · {fmtKm(q.totalLengthM)}
              </p>
              <ul className="mb-3 text-sm text-slate-800">
                {q.curingLogs.map((l) => (
                  <li key={l.id}>{t("Lot")} {l.lotNo ?? "–"} · {t("Drum")} {l.coreDrumNo} · {fmtM(len(l))}</li>
                ))}
              </ul>
              <div className="flex flex-wrap items-start gap-3">
                <LinkButton href={`/transfers/${q.id}`} variant="secondary">{t("Print / share")}</LinkButton>
                {mayTransfer && (
                  <>
                    <ActionForm action={markDispatched} submit={t("Mark dispatched")} className="[&>div]:mt-0" confirm={t("Mark {req} as dispatched? All {n} drums on it will be marked Sent. This cannot be undone.", { req: q.reqNo, n: q.curingLogs.length })}>
                      <input type="hidden" name="id" value={q.id} />
                    </ActionForm>
                    <ActionForm action={cancelRequisition} submit={t("Cancel requisition")} variant="secondary" className="[&>div]:mt-0" confirm={t("Cancel {req}? Its drums go back to the ready list.", { req: q.reqNo })}>
                      <input type="hidden" name="id" value={q.id} />
                    </ActionForm>
                  </>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      <h2 className="mt-8 mb-2 text-base font-semibold text-slate-900">{t("Recently dispatched")}</h2>
      {!sent.length ? (
        <EmptyState>{t("Nothing dispatched yet.")}</EmptyState>
      ) : (
        <Table>
          <thead>
            <tr><th>{t("Sent on")}</th><th>{t("Lot no")}</th><th>{t("Drum no")}</th><th>{t("Party / Item")}</th><th>{t("Line")}</th><th className="text-right">{t("Length")}</th><th>{t("Requisition")}</th></tr>
          </thead>
          <tbody>
            {sent.map((r) => (
              <tr key={r.id}>
                <td className="whitespace-nowrap">{fmtDate(r.sentDate)}</td>
                <td>{r.lotNo ?? "–"}</td>
                <td className="font-medium">{r.drumId ? <Link href={`/drums/${r.drumId}`} className="underline">{r.coreDrumNo}</Link> : r.coreDrumNo}</td>
                <td><DrumInfo drum={r.drum ?? null} /></td>
                <td>{r.drum?.line.name ?? "–"}</td>
                <td className="text-right tabular-nums">{fmtM(len(r))}</td>
                <td>{r.requisition ? <Link href={`/transfers/${r.requisition.id}`} className="inline-flex min-h-11 items-center text-blue-700 underline">{r.requisition.reqNo}</Link> : "–"}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </>
  );
}
