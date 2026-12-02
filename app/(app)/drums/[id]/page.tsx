// Drum detail (guide 6.3): timeline, curing cycles, tests, alerts, tracker row, audit history, actions.
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { can, isStaff, viewer } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { fmtDateOnly, fmtDateTime, fmtDuration, fmtM, hoursBetween, sizeTag } from "@/lib/format";
import { Card, Chip, EmptyState, Field, PageHeader, Select, Table } from "@/components/ui";
import { StatusChip } from "@/components/ui/server";
import { SubmitButton } from "@/components/ui/client";
import { TrackerEdit } from "@/components/tracker/edit";
import { REASONS, mayEditTracker, trackId, type TrackerField } from "@/lib/tracker";
import { linkCuringRow, setCuringItem } from "@/actions/drums";
import { ConfirmForm } from "@/components/drums/confirm-form";
import { nextAction } from "@/lib/next-action";
import { StepBar } from "@/components/home/step-bar";
import { CONCERN_INCLUDE, recipeId, drumConcerns, readingWindow, tankName, tankOf, tankReadings } from "@/services/concern-data";
import { possibleReasons } from "@/lib/concerns";
import { ConcernChecklist, TempLine } from "@/components/concerns";
import { getT, say } from "@/lib/i18n";

const show = (v: unknown) => (v == null ? "–" : typeof v === "string" ? v : JSON.stringify(v));

export default async function DrumPage({ params }: { params: Promise<{ id: string }> }) {
  const [user, t] = await Promise.all([viewer(), getT()]);
  const { id } = await params;
  const now = new Date();
  const [drum, settings, full] = await Promise.all([
    prisma.drum.findUnique({
      where: { id },
      include: {
        line: true,
        product: { select: { code: true } },
        tracker: { include: { curingLog: { select: { lotNo: true, cycleNo: true } } } },
        curingLogs: { orderBy: { cycleNo: "asc" }, include: { curingUnit: true, requisition: true, hotSetTests: { orderBy: { testedAt: "asc" } } } },
      },
    }),
    getSettings(),
    prisma.drum.findUnique({ where: { id }, include: CONCERN_INCLUDE }),
  ]);
  if (!drum || !full) notFound();
  const win = readingWindow([full], now);
  const readings = win ? await tankReadings(win[0], win[1]) : new Map();
  const checks = drumConcerns(full, readings, now, settings);
  const cur = full.curingLogs.at(-1);
  const tankNo = cur ? tankOf(cur) : null;
  // Same filter as possibleReasons, kept per concern so each reason renders in the chosen language.
  const reasons = checks.filter((c) => possibleReasons([c]).length).map((c) => say(t, c.reasonMsg, c.reason!));

  const logs = drum.curingLogs;
  const tests = logs.flatMap((l) => l.hotSetTests.map((x) => ({ ...x, cycleNo: l.cycleNo })));
  const tracker = drum.tracker;
  const ids = [drum.id, ...logs.map((l) => l.id), ...tests.map((x) => x.id), ...(tracker ? [tracker.id] : [])];
  const canLink = drum.isCuringItem && can(user, drum.status === "DATA_ERROR" ? "resolveDataError" : "curingEntry");

  const [escalations, history, candidates] = await Promise.all([
    prisma.escalation.findMany({ where: { objectId: { in: ids }, alertId: { not: null } }, include: { alert: { include: { person: true } } } }),
    // Row ids are cuids, unique across tables, so the id list alone picks this drum's history.
    prisma.auditLog.findMany({ where: { rowId: { in: ids } }, orderBy: { changedAt: "desc" }, take: 100 }),
    canLink
      ? prisma.curingLog.findMany({
          where: { drumId: null, coreDrumNo: { equals: drum.drumNo, mode: "insensitive" } },
          orderBy: { curingStartAt: "asc" },
          include: { curingUnit: true },
        })
      : [],
  ]);
  const alerts = [...new Map(escalations.flatMap((e) => (e.alert ? [[e.alert.id, e.alert] as const] : []))).values()].sort(
    (a, b) => b.queuedAt.getTime() - a.queuedAt.getTime(),
  );

  // Timeline of the latest cycle. The 6-hour check is on the first curing start.
  const latest = logs.at(-1);
  const lastTest = latest?.hotSetTests.at(-1);
  const startDelay = drum.unloadedAt && logs[0] ? hoursBetween(drum.unloadedAt, logs[0].curingStartAt) : null;
  const testDelay = lastTest && latest?.testDueAt ? hoursBetween(latest.testDueAt, lastTest.testedAt) : null;
  const steps: { name: string; at?: Date | null; who?: string | null; note?: string | null; breach?: string | false | null }[] = [
    { name: t("Unloaded"), at: drum.unloadedAt, who: drum.enteredBy, note: drum.unloadedAt ? null : t("{date}, time unknown", { date: fmtDateOnly(drum.unloadDate) }) },
    {
      name: t("Curing start"),
      at: latest?.curingStartAt,
      who: latest?.createdBy,
      breach: startDelay != null && startDelay > settings.curingStartLimitHours && t("Late: first curing started {took} after unload. The limit is {limit} h.", { took: fmtDuration(startDelay), limit: settings.curingStartLimitHours }),
    },
    {
      name: t("Curing end"),
      at: latest?.curingEndAt,
      breach: latest?.timeCheck === "UNDER_CURED" && t("Under-cured: {actual} against {planned} approved.", { actual: fmtDuration(latest.actualCuringHrs), planned: fmtDuration(latest.plannedCuringHrs) }),
    },
    { name: t("Test due"), at: latest?.testDueAt, breach: drum.status === "TEST_OVERDUE" && t("Test overdue: no result entered yet.") },
    {
      name: t("Result"),
      at: lastTest?.testedAt,
      who: lastTest?.testedBy,
      note: lastTest && (lastTest.result === "PASS" ? t("Pass") : null),
      breach:
        [
          lastTest?.result === "FAIL" && t("Fail: hold / re-cure."),
          testDelay != null && testDelay > settings.testOverdueGraceHours && t("Tested {took} after the test was due. Allowed: {limit} h.", { took: fmtDuration(testDelay), limit: settings.testOverdueGraceHours }),
        ]
          .filter(Boolean)
          .join(" ") || null,
    },
    { name: t("Requisition"), at: latest?.requisition?.raisedAt, who: latest?.requisition?.raisedBy, note: latest?.requisition?.reqNo },
    { name: t("Sent"), at: latest?.sentDate },
  ];
  // Same journey bar as the home cards.
  const journey = nextAction(
    drum,
    latest
      ? {
          curingStartAt: latest.curingStartAt,
          curingEndAt: latest.curingEndAt,
          plannedCuringHrs: latest.plannedCuringHrs == null ? null : Number(latest.plannedCuringHrs),
          testDueAt: latest.testDueAt,
          testedAt: lastTest?.testedAt ?? null,
          requisitionRaisedAt: latest.requisition?.raisedAt ?? null,
        }
      : null,
    new Date(),
    settings,
  );
  let prev = null as Date | null;
  const timeline = steps.map((s) => {
    const took = s.at && prev ? hoursBetween(prev, s.at) : null;
    if (s.at) prev = s.at;
    return { ...s, took };
  });

  const manual = (field: TrackerField, label: string) => {
    if (!tracker) return null;
    const value = tracker[field] ?? "";
    return (
      <div>
        <dt className="text-xs text-slate-600">{label}</dt>
        <dd>
          {mayEditTracker(user, field, tracker.closedAt != null) ? (
            <TrackerEdit id={tracker.id} field={field} value={value} label={label} />
          ) : field === "reason" && tracker.reason ? (
            t(REASONS[tracker.reason])
          ) : (
            value || "–"
          )}
        </dd>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <PageHeader title={t("Drum {no}", { no: drum.drumNo })} sub={`${t("Grid / ERP ID {id}", { id: drum.gridEntryId })} · ${drum.line.name}`}>
        <StatusChip status={drum.status} />
        {!drum.unloadedAt && <Chip>{t("time unknown")}</Chip>}
        {drum.dataFlags.map((f) => (
          <Chip key={f}>{f.replaceAll("_", " ").toLowerCase()}</Chip>
        ))}
      </PageHeader>

      <Card title={`${t("Drum {no}", { no: drum.drumNo })} · ${t("Grid / ERP ID {id}", { id: drum.gridEntryId })}${cur?.lotNo ? ` · ${t("Lot {lot}", { lot: cur.lotNo })}` : ""}`}>
        <p className="text-sm text-slate-700">
          {[sizeTag(drum.coreItem), fmtM(drum.lengthM), t("Party: {party}", { party: drum.party ?? t("not given") }), t("Item {item}", { item: drum.product?.code ?? drum.coreItem })].filter(Boolean).join(" · ")}
        </p>
        <p className="mb-3 text-sm text-slate-700">
          {cur
            ? [
                t("Compound: {compound}", { compound: cur.xlpeCompound ?? t("not given") }),
                t("Material age / batch: {batch}", { batch: cur.materialBatch ?? t("not recorded") }),
                tankName(cur) ?? t("Tank not given"),
                cur.recipe ? t("Recipe {id} {hrs} ({state})", { id: recipeId(cur.recipe.remarks) ?? "", hrs: fmtDuration(cur.recipe.approvedCuringHrs), state: t(cur.recipe.status === "APPROVED" && cur.recipe.inUse ? "approved" : "trial") }) : t("No recipe"),
              ].join(" · ")
            : t("Not in curing yet")}
        </p>
        <ConcernChecklist
          list={checks}
          extra={{
            1: drum.unloadedAt && logs[0] ? <span className="block text-slate-600">{t("Unloaded {at} → tank {start}", { at: fmtDateTime(drum.unloadedAt), start: fmtDateTime(logs[0].curingStartAt) })}</span> : null,
            2: cur && tankNo ? <TempLine readings={readings.get(tankNo) ?? []} from={cur.curingStartAt} to={cur.curingEndAt ?? now} /> : null,
          }}
        />
        <p className="mt-3 text-sm text-slate-700">
          <span className="font-medium">{t("Possible reasons for this result:")}</span> {reasons.length ? reasons.join(" · ") : t("no concern found")}
        </p>
      </Card>

      <Card>
        <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <div><dt className="text-xs text-slate-600">{t("Party")}</dt><dd>{drum.party ?? t("Party not given")}</dd></div>
          <div><dt className="text-xs text-slate-600">{t("Item")}</dt><dd>{drum.coreItem}</dd></div>
          <div><dt className="text-xs text-slate-600">{t("Item code")}</dt><dd>{drum.product?.code ?? "–"}</dd></div>
          <div><dt className="text-xs text-slate-600">{t("Size")}</dt><dd>{sizeTag(drum.coreItem) ? <Chip tone="blue">{sizeTag(drum.coreItem)}</Chip> : "–"}</dd></div>
          <div><dt className="text-xs text-slate-600">{t("Length")}</dt><dd className="tabular-nums">{fmtM(drum.lengthM)}</dd></div>
          <div><dt className="text-xs text-slate-600">{t("Prod orders")}</dt><dd>{drum.prodOrders.join(", ") || "–"}</dd></div>
          <div><dt className="text-xs text-slate-600">{t("Drum size")}</dt><dd>{drum.drumSize ?? "–"}</dd></div>
        </dl>
      </Card>

      <Card title={latest && latest.cycleNo > 1 ? t("Timeline – curing cycle {n}", { n: latest.cycleNo }) : t("Timeline")}>
        <div className="mb-4">
          <StepBar current={journey.step} late={journey.tone === "red" ? journey.step : null} />
        </div>
        <ol className="space-y-3">
          {timeline.map((s) => (
            <li key={s.name} className={`border-l-4 pl-3 text-sm ${s.breach ? "border-red-600" : s.at ? "border-green-600" : "border-slate-200"}`}>
              <div className="font-medium text-slate-900">{s.name}</div>
              <div className="text-slate-600">
                {s.at ? fmtDateTime(s.at) : (s.note ?? t("Not yet"))}
                {s.at && s.note ? ` · ${s.note}` : ""}
                {s.who ? ` · ${s.who}` : ""}
                {s.took != null ? ` · ${t("{took} after the previous step", { took: fmtDuration(s.took) })}` : ""}
              </div>
              {s.breach && <div className="font-medium text-red-700">{t("Limit broken – {breach}", { breach: s.breach })}</div>}
            </li>
          ))}
        </ol>
      </Card>

      <Card title={t("Curing cycles")}>
        {logs.length === 0 ? (
          <EmptyState>{t("No curing row is linked to this drum yet")}</EmptyState>
        ) : (
          <Table>
            <thead>
              <tr>
                <th>{t("Cycle")}</th><th>{t("Lot no")}</th><th>{t("Tank")}</th><th>{t("Start")}</th><th>{t("End")}</th><th>{t("Approved")}</th><th>{t("Actual")}</th><th>{t("Deviation")}</th>
                <th>{t("Time check")}</th><th>{t("Visual")}</th><th>{t("Test due")}</th><th>{t("Result")}</th><th>{t("Status")}</th><th>{t("Linked")}</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((l) => (
                <tr key={l.id} className="whitespace-nowrap">
                  <td>{l.cycleNo}</td>
                  <td>{l.lotNo ?? "–"}</td>
                  <td>{l.curingUnit?.name ?? l.chamberTankText ?? "–"}</td>
                  <td>{fmtDateTime(l.curingStartAt)}</td>
                  <td>{fmtDateTime(l.curingEndAt)}</td>
                  <td>{fmtDuration(l.plannedCuringHrs)}</td>
                  <td>{fmtDuration(l.actualCuringHrs)}</td>
                  <td>{fmtDuration(l.hoursDeviation)}</td>
                  <td><StatusChip status={l.timeCheck} /></td>
                  <td><StatusChip status={l.visualCheck} /></td>
                  <td>{fmtDateTime(l.testDueAt)}</td>
                  <td><StatusChip status={l.testResult} /></td>
                  <td><StatusChip status={l.lotStatus} /></td>
                  <td>{l.matchMethod === "MANUAL" ? t("By a person") : l.matchMethod === "AUTO" ? t("Automatic") : "–"}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      <Card title={t("Hot set tests")}>
        {tests.length === 0 ? (
          <EmptyState>{t("No hot set test entered yet")}</EmptyState>
        ) : (
          <Table>
            <thead>
              <tr><th>{t("Cycle")}</th><th>{t("Tested at")}</th><th>{t("Tested by")}</th><th>{t("Sample end")}</th><th>{t("Test type")}</th><th>{t("Hot set %")}</th><th>{t("Permanent set %")}</th><th>{t("Result")}</th><th>{t("Remarks")}</th></tr>
            </thead>
            <tbody>
              {tests.map((x) => (
                <tr key={x.id}>
                  <td>{x.cycleNo}</td>
                  <td className="whitespace-nowrap">{fmtDateTime(x.testedAt)}</td>
                  <td>{x.testedBy ?? "–"}</td>
                  <td>{x.sampleEnd ?? "–"}</td>
                  <td>{x.testType ?? "–"}</td>
                  <td className="tabular-nums">{x.hotSetPct?.toString() ?? "–"}</td>
                  <td className="tabular-nums">{x.permanentSetPct?.toString() ?? "–"}</td>
                  <td><StatusChip status={x.result} /></td>
                  <td>{x.remarks ?? "–"}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      <Card title={t("Missing Drum Tracker")}>
        {!tracker ? (
          <EmptyState>{t("This drum has never been on the Missing Drum Tracker")}</EmptyState>
        ) : (
          <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            <div><dt className="text-xs text-slate-600">{t("Track ID")}</dt><dd>{trackId(tracker.trackNo)}</dd></div>
            <div><dt className="text-xs text-slate-600">{t("Status")}</dt><dd><StatusChip status={tracker.status} /></dd></div>
            <div>
              <dt className="text-xs text-slate-600">{t("Hours since unload")}</dt>
              <dd>{!drum.unloadedAt ? <Chip>{t("time unknown")}</Chip> : tracker.closedAt ? "–" : fmtDuration(hoursBetween(drum.unloadedAt, new Date()))}</dd>
            </div>
            <div><dt className="text-xs text-slate-600">{t("Curing row")}</dt><dd>{tracker.curingLog ? (tracker.curingLog.lotNo ?? t("Cycle {n}", { n: tracker.curingLog.cycleNo })) : "–"}</dd></div>
            <div><dt className="text-xs text-slate-600">{t("Curing start")}</dt><dd>{fmtDateTime(tracker.curingStartAt)}</dd></div>
            <div><dt className="text-xs text-slate-600">{t("Hours late")}</dt><dd>{fmtDuration(tracker.hoursLate)}</dd></div>
            <div><dt className="text-xs text-slate-600">{t("Escalation level")}</dt><dd>{tracker.escalationLevel}</dd></div>
            <div><dt className="text-xs text-slate-600">{t("Last alert")}</dt><dd>{fmtDateTime(tracker.lastAlertAt)}</dd></div>
            <div><dt className="text-xs text-slate-600">{t("Closed on")}</dt><dd>{fmtDateTime(tracker.closedAt)}</dd></div>
            {manual("reason", t("Reason"))}
            {manual("remarks", t("Remarks"))}
            {manual("mdRemarks", t("MD Remarks"))}
          </dl>
        )}
      </Card>

      {(canLink || can(user, "masters")) && (
        <Card title={t("Actions")}>
          <div className="grid gap-6 md:grid-cols-2">
            {canLink && (
              <div>
                <h3 className="mb-2 text-sm font-medium text-slate-900">{t("Link to a curing row")}</h3>
                {candidates.length === 0 ? (
                  <p className="text-sm text-slate-600">{t("No unlinked curing row has drum no {no}.", { no: drum.drumNo })}</p>
                ) : (
                  <ConfirmForm action={linkCuringRow.bind(null, drum.id)} confirmText={t("Link this curing row to drum {no} (Grid / ERP ID {id})? This cannot be undone from this screen.", { no: drum.drumNo, id: drum.gridEntryId })}>
                    <Field id="logId" label={t("Unlinked curing rows with this drum no")}>
                      <Select id="logId" name="logId" required defaultValue="">
                        <option value="" disabled>{t("Choose a curing row")}</option>
                        {candidates.map((c) => (
                          <option key={c.id} value={c.id}>
                            {[c.lotNo ?? t("No lot no"), t("started {at}", { at: fmtDateTime(c.curingStartAt) }), c.curingUnit?.name ?? c.chamberTankText].filter(Boolean).join(" · ")}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <SubmitButton>{t("Link curing row")}</SubmitButton>
                  </ConfirmForm>
                )}
              </div>
            )}
            {can(user, "masters") && (
              <div>
                <h3 className="mb-2 text-sm font-medium text-slate-900">{t(drum.isCuringItem ? "Not a curing item?" : "Marked as not a curing item")}</h3>
                <ConfirmForm
                  action={setCuringItem.bind(null, drum.id, !drum.isCuringItem)}
                  confirmText={
                    drum.isCuringItem
                      ? t("Mark drum {no} as not a curing item? It will leave every curing list, count and alert.", { no: drum.drumNo })
                      : t("Put drum {no} back in the curing lists? The curing checks will apply to it again.", { no: drum.drumNo })
                  }
                >
                  <p className="text-sm text-slate-600">{t("Compact and bare conductors are not cured. The drum stays on record either way.")}</p>
                  <SubmitButton variant="secondary">{t(drum.isCuringItem ? "Mark as not a curing item" : "Undo – it is a curing item")}</SubmitButton>
                </ConfirmForm>
              </div>
            )}
          </div>
        </Card>
      )}

      <Card title={t("Alerts sent")}>
        {alerts.length === 0 ? (
          <EmptyState>{t("No alerts have been sent about this drum")}</EmptyState>
        ) : (
          <Table>
            <thead>
              <tr><th>{t("When")}</th><th>{t("Level")}</th><th>{t("To")}</th><th>{t("Status")}</th><th>{t("Message")}</th></tr>
            </thead>
            <tbody>
              {alerts.map((a) => (
                <tr key={a.id}>
                  <td className="whitespace-nowrap">{fmtDateTime(a.sentAt ?? a.queuedAt)}</td>
                  <td>{a.level ?? "–"}</td>
                  <td className="whitespace-nowrap">{a.person?.name ?? ((isStaff(user) && a.phone) || "–")}</td>
                  <td><StatusChip status={a.status} />{a.isTest && <> <Chip>{t("test")}</Chip></>}</td>
                  <td className="min-w-64">{a.message}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      <Card title={t("Change history")}>
        {history.length === 0 ? (
          <EmptyState>{t("No changes recorded for this drum")}</EmptyState>
        ) : (
          <Table>
            <thead>
              <tr><th>{t("When")}</th><th>{t("Who")}</th><th>{t("Record")}</th><th>{t("Field")}</th><th>{t("From")}</th><th>{t("To")}</th></tr>
            </thead>
            <tbody>
              {history.map((h) => (
                <tr key={h.id}>
                  <td className="whitespace-nowrap">{fmtDateTime(h.changedAt)}</td>
                  <td>{h.changedBy ?? "–"}</td>
                  <td className="whitespace-nowrap">{h.tableName.replaceAll("_", " ")}</td>
                  <td>{h.field ?? h.action.toLowerCase()}</td>
                  <td>{show(h.oldValue)}</td>
                  <td>{show(h.newValue)}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  );
}
