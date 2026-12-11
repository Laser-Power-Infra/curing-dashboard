// KGP HT Core Transfer Card (MD guide v2, 08-Dec-2026): the latest card, "Generate now" (Rev + 1), the ERP check panel (§4.8) and past cards.
// The daily run is the scheduler's job /api/jobs/card; the card itself is built from the plant's sheets in services/transfer-card.ts.
import { prisma } from "@/lib/prisma";
import { can, viewer } from "@/lib/auth";
import { fmtDateOnly, fmtDateTime, fmtKm } from "@/lib/format";
import { Banner, Card, Chip, EmptyState, LinkButton, PageHeader, Table, type Tone } from "@/components/ui";
import { ActionForm } from "@/components/action-form";
import { generateCardNow } from "@/actions/transfer-card";
import { cardSettings } from "@/services/transfer-card";
import { mailConfigured } from "@/services/mail";
import { KGP_STOCK_KEY, type KgpStockRow } from "@/services/sfg-sync";
import { getT } from "@/lib/i18n";

const MAIL: Record<string, { label: string; tone: Tone }> = {
  SENT: { label: "Mailed", tone: "green" },
  SKIPPED: { label: "Not mailed – mail not set up", tone: "amber" },
  FAILED: { label: "Mail failed", tone: "red" },
};

export default async function TransferCardPage() {
  const [user, t, settings, stock, cards] = await Promise.all([
    viewer(),
    getT(),
    cardSettings(),
    prisma.setting.findUnique({ where: { key: KGP_STOCK_KEY } }),
    prisma.transferCard.findMany({
      orderBy: [{ cardDate: "desc" }, { rev: "desc" }],
      take: 60,
      select: { id: true, cardDate: true, rev: true, s1Drums: true, s1M: true, s2Drums: true, s2M: true, generatedAt: true, generatedBy: true, mailStatus: true, mailError: true },
    }),
  ]);
  const latest = cards[0];
  const mail = (s: string | null) => (s ? MAIL[s] : null);
  // ERP check (guide v2 §4.8): the ERP stock of HT core in the Sioplas 4 WIP godown, by item, against the card total. On this page only – never on the PDF or in the mail.
  const snap = stock?.value as { at?: string; rows?: KgpStockRow[] } | undefined;
  const erp = new Map<string, { name: string; km: number }>();
  for (const r of snap?.rows ?? []) if (r.itemName.toUpperCase().includes("CORE INSULATED")) erp.set(r.itemCode, { name: r.itemName, km: (erp.get(r.itemCode)?.km ?? 0) + r.km });
  const erpKm = [...erp.values()].reduce((s, x) => s + x.km, 0);

  return (
    <div className="space-y-4">
      <PageHeader title={t("KGP HT Core Transfer Card")} sub={t("Made by the app every day at {time} IST and mailed to logistics. Follow only the latest version.", { time: settings.runAt })}>
        {can(user, "transfer") && <ActionForm action={generateCardNow} submit={t("Generate now")} confirm={settings.hold ? t("Make a new revision of today's card and mail it to the MD only?") : t("Make a new revision of today's card and mail it to everyone on the list?")} />}
      </PageHeader>
      {settings.hold && <Banner>{t("On hold: cards are mailed to the MD only, not to the plant, until he approves the card.")}</Banner>}
      {!mailConfigured() && <Banner>{t("Mail is not set up yet: cards are made and saved here, but not mailed.")}</Banner>}

      {!latest ? (
        <EmptyState>{t("No card yet. The first one is made at {time} IST, or press Generate now.", { time: settings.runAt })}</EmptyState>
      ) : (
        <Card
          title={
            <span className="flex flex-wrap items-center gap-2">
              {t("Latest · {date} · Rev {rev}", { date: fmtDateOnly(latest.cardDate), rev: latest.rev })}
              {mail(latest.mailStatus) && <Chip tone={mail(latest.mailStatus)!.tone}>{t(mail(latest.mailStatus)!.label)}</Chip>}
            </span>
          }
        >
          <p className="mb-2 text-sm text-slate-700">
            {t("Transfer today: {n} drums · {km}", { n: latest.s1Drums, km: fmtKm(latest.s1M) })} · {t("Next to transfer: {n} drums · {km}", { n: latest.s2Drums, km: fmtKm(latest.s2M) })} ·{" "}
            <a href={`/api/transfer-card/${latest.id}?download=1`} className="font-medium text-blue-700 underline">{t("Download PDF")}</a>
          </p>
          {latest.mailError && <p className="mb-2 text-sm text-red-700">{latest.mailError}</p>}
          <iframe src={`/api/transfer-card/${latest.id}`} title={t("KGP HT Core Transfer Card")} className="h-[80vh] w-full rounded-md border border-slate-200" />
        </Card>
      )}

      {latest && snap?.at && (
        <Card title={t("ERP check · not on the card")}>
          <Table>
            <thead><tr><th>{t("Item")}</th><th>{t("ERP balance (core km)")}</th></tr></thead>
            <tbody>
              {[...erp].filter(([, x]) => Math.abs(x.km) >= 0.01).map(([code, x]) => (
                <tr key={code}><td>{code} · {x.name}</td><td className="tabular-nums">{x.km.toFixed(2)}</td></tr>
              ))}
            </tbody>
          </Table>
          <p className="mt-2 text-sm text-slate-700">
            {t("ERP balance: {a} core km · Card total (section 1 + 2): {b} core km · Difference: {d} core km · ERP data time: {at}", { a: erpKm.toFixed(2), b: ((Number(latest.s1M) + Number(latest.s2M)) / 1000).toFixed(2), d: (erpKm - (Number(latest.s1M) + Number(latest.s2M)) / 1000).toFixed(2), at: fmtDateTime(new Date(snap.at)) })}
          </p>
        </Card>
      )}

      {cards.length > 0 && (
        <Card title={t("Past cards")}>
          <Table>
            <thead>
              <tr><th>{t("Card")}</th><th>{t("Transfer today")}</th><th>{t("Next to transfer")}</th><th>{t("Made")}</th><th>{t("Mail")}</th><th>PDF</th></tr>
            </thead>
            <tbody>
              {cards.map((c) => (
                <tr key={c.id}>
                  <td className="whitespace-nowrap">{fmtDateOnly(c.cardDate)} · Rev {c.rev}</td>
                  <td className="tabular-nums">{t("{n} drums · {km}", { n: c.s1Drums, km: fmtKm(c.s1M) })}</td>
                  <td className="tabular-nums">{t("{n} drums · {km}", { n: c.s2Drums, km: fmtKm(c.s2M) })}</td>
                  <td className="whitespace-nowrap">{fmtDateTime(c.generatedAt)} · {c.generatedBy === "job:card" ? t("daily run") : c.generatedBy}</td>
                  <td>{mail(c.mailStatus) ? <Chip tone={mail(c.mailStatus)!.tone}>{t(mail(c.mailStatus)!.label)}</Chip> : "–"}</td>
                  <td><LinkButton href={`/api/transfer-card/${c.id}?download=1`} variant="secondary" prefetch={false}>{t("Download")}</LinkButton></td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      )}
    </div>
  );
}
