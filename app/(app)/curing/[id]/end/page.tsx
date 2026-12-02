import { prisma } from "@/lib/prisma";
import { can, viewer } from "@/lib/auth";
import { findRecipe } from "@/services/rules";
import { fmtDateTime, fmtDuration, toIstInput } from "@/lib/format";
import { Banner, EmptyState, LinkButton, PageHeader } from "@/components/ui";
import { EndCuringForm } from "@/components/curing/end-form";
import { getT } from "@/lib/i18n";

export default async function EndCuringPage({ params }: { params: Promise<{ id: string }> }) {
  const [user, t] = await Promise.all([viewer(), getT()]);
  const { id } = await params;
  const log = await prisma.curingLog.findUnique({ where: { id }, include: { curingUnit: true } });
  const recipe = log?.xlpeCompound && log.productId ? await findRecipe(log.xlpeCompound, log.productId) : null;

  return (
    <>
      <PageHeader
        title={t("End curing")}
        sub={log && `${t("Drum {no}", { no: log.coreDrumNo })}${log.lotNo ? ` · ${t("Lot {lot}", { lot: log.lotNo })}` : ""} · ${log.curingUnit?.name ?? log.chamberTankText ?? t("tank not set")} · ${t("started {at}", { at: fmtDateTime(log.curingStartAt) })} · ${t("approved {hrs}", { hrs: recipe ? fmtDuration(recipe.approvedCuringHrs) : t("– (no recipe)") })}`}
      >
        <LinkButton variant="secondary" href="/curing">{t("Back to curing log")}</LinkButton>
      </PageHeader>
      {!log ? (
        <EmptyState>{t("This curing entry was not found")}</EmptyState>
      ) : log.curingEndAt ? (
        <EmptyState>{t("Curing was already ended for this drum at {at}", { at: fmtDateTime(log.curingEndAt) })}</EmptyState>
      ) : !can(user, "curingEntry") ? (
        <Banner>{t("Only the curing team can end curing.")}</Banner>
      ) : (
        <EndCuringForm id={log.id} startMs={log.curingStartAt.getTime()} plannedHrs={recipe?.approvedCuringHrs ?? null} now={toIstInput(new Date())} />
      )}
    </>
  );
}
