import { prisma } from "@/lib/prisma";
import { can, viewer } from "@/lib/auth";
import { fmtDateTime, fmtM, toIstInput } from "@/lib/format";
import { Banner, Card, EmptyState, LinkButton, PageHeader } from "@/components/ui";
import { TestForm } from "@/components/tests/new-form";
import { getT } from "@/lib/i18n";

export default async function NewTestPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [user, t] = await Promise.all([viewer(), getT()]);
  const { log: logId } = await searchParams;
  const log = typeof logId === "string" ? await prisma.curingLog.findUnique({ where: { id: logId }, include: { hotSetTests: { take: 1 } } }) : null;

  return (
    <>
      <PageHeader title={t("Enter hot set result")}>
        <LinkButton variant="secondary" href="/tests">{t("Back to tests due")}</LinkButton>
      </PageHeader>
      {!log ? (
        <EmptyState>{t("Choose a drum from the Tests due list")}</EmptyState>
      ) : !log.curingEndAt ? (
        <EmptyState>{t("Curing has not ended for drum {no} yet", { no: log.coreDrumNo })}</EmptyState>
      ) : log.testResult || log.hotSetTests.length ? (
        <EmptyState>{t("A result is already entered for drum {no}", { no: log.coreDrumNo })}</EmptyState>
      ) : !can(user, "testEntry") ? (
        <Banner>{t("Only the lab can enter hot set results.")}</Banner>
      ) : (
        <div className="max-w-xl space-y-4">
          <Card>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm [&_dd]:font-medium [&_dd]:text-slate-900 [&_dt]:text-xs [&_dt]:text-slate-600">
              <div><dt>{t("Lot no")}</dt><dd>{log.lotNo ?? "–"}</dd></div>
              <div><dt>{t("Drum no")}</dt><dd>{log.coreDrumNo}{log.cycleNo > 1 && ` ${t("(cycle {n})", { n: log.cycleNo })}`}</dd></div>
              <div><dt>{t("Length")}</dt><dd>{fmtM(log.lengthM)}</dd></div>
              <div><dt>{t("Curing ended")}</dt><dd>{fmtDateTime(log.curingEndAt)}</dd></div>
              <div><dt>{t("Test due")}</dt><dd>{fmtDateTime(log.testDueAt)}</dd></div>
            </dl>
          </Card>
          <TestForm curingLogId={log.id} drumNo={log.coreDrumNo} now={toIstInput(new Date())} />
        </div>
      )}
    </>
  );
}
