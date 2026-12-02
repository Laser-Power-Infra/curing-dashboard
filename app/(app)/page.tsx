// Operator home: "what to do now" – one card per open drum, the late ones first. Office numbers live at /office.
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { DrumStatus, type AlertTrigger } from "@/generated/prisma/enums";
import { can, viewer, type Perm, type SessionUser } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { drumScope } from "@/lib/scope";
import { fmtKm, fmtPct, istDay, istDayStart } from "@/lib/format";
import { L } from "@/lib/labels";
import { kindOf, nextAction, type Action, type Kind } from "@/lib/next-action";
import { compliance, passRate } from "@/services/rules";
import { EmptyState, STATUS } from "@/components/ui";
import { Bi } from "@/components/ui/server";
import { getLang, getT, pick } from "@/lib/i18n";
import { ActionForm } from "@/components/action-form";
import { one, qs, type SP } from "@/components/drums/shared";
import { markDispatched, raiseRequisition } from "@/actions/transfers";
import { BIG_BTN, BIG_FORM, DrumCard } from "@/components/home/drum-card";
import { ladderLevels } from "@/components/home/ladder";
import { Tour } from "@/components/home/tour";
import { CONCERN_INCLUDE, drumConcerns, readingWindow, tankOf, tankName, tankReadings } from "@/services/concern-data";
import type { Reading } from "@/lib/concerns";

const DAY_MS = 86_400_000;
// shortcut: at most this many open drums per team (oldest unload first) and this many green cards drawn; add paging if the backlog outgrows it.
const CAP = 200;
const GREEN_SHOWN = 30;

const VIEWS = [
  { view: "all", label: "Sab / All" },
  { view: "curing", label: "Curing" },
  { view: "lab", label: "Lab / Test" },
  { view: "transfer", label: "Bhejna / Transfer" },
] as const;
type View = (typeof VIEWS)[number]["view"];

// The job in words, the big button's label and the permission it needs.
const ACTIONS: Record<Exclude<Action, "none">, { text: string; button: string; perm: Perm }> = {
  load: { text: "Tank mein daalein / Put in tank", button: L.loadInTank, perm: "curingEntry" },
  endCuring: { text: "Curing khatam karein / End curing", button: L.curingEnded, perm: "curingEntry" },
  test: { text: "Test ka nateeja bharein / Enter test result", button: L.testResult, perm: "testEntry" },
  requisition: { text: "Requisition banayein / Raise requisition", button: L.raiseRequisition, perm: "transfer" },
  dispatch: { text: "Polypark bhejein / Dispatch to Polypark", button: L.dispatched, perm: "transfer" },
};
// Whose rule names the responsible person of a card.
const OWNER: Record<Kind, AlertTrigger> = { curing: "DRUM_NOT_IN_CURING", lab: "TEST_OVERDUE", transfer: "PASSED_NO_REQUISITION" };
const TONE_ORDER = { red: 0, amber: 1, green: 2 };

function defaultView(user: SessionUser): View {
  if (user.roles.some((r) => r === "MD" || r === "PRODUCTION_HEAD" || r === "ADMIN")) return "all";
  const mine = ([["CURING", "curing"], ["LAB", "lab"], ["TRANSFER", "transfer"]] as const).filter(([role]) => user.roles.includes(role));
  return mine.length === 1 ? mine[0][1] : "all";
}

export default async function HomePage({ searchParams }: { searchParams: Promise<SP> }) {
  const [user, t, lang] = await Promise.all([viewer(), getT(), getLang()]);
  const asked = one((await searchParams).view);
  const view = VIEWS.find((v) => v.view === asked)?.view ?? defaultView(user);
  const now = new Date();
  const today = istDay(now);
  const scope = drumScope();
  const kinds = (["curing", "lab", "transfer"] as const).filter((k) => view === "all" || view === k);
  const openStatuses = Object.values(DrumStatus).filter((s) => s !== "SENT" && s !== "NOT_CURING_ITEM");

  const [settings, byStatus, unloadedToday, tests, rules, ...perKind] = await Promise.all([
    getSettings(),
    prisma.drum.groupBy({ by: ["status"], where: scope, _count: { _all: true }, _sum: { lengthM: true } }),
    prisma.drum.findMany({
      where: { ...scope, unloadDate: today },
      select: { unloadedAt: true, status: true, curingLogs: { where: { cycleNo: 1 }, select: { curingStartAt: true }, take: 1 } },
    }),
    prisma.hotSetTest.findMany({ where: { testedAt: { gte: new Date(now.getTime() - 30 * DAY_MS) }, curingLog: { cycleNo: 1, drum: scope } }, select: { result: true } }),
    prisma.escalationRule.findMany({
      where: { active: true, trigger: { in: ["DRUM_NOT_IN_CURING", "TEST_OVERDUE", "TEST_FAILED", "PASSED_NO_REQUISITION"] } },
      orderBy: { level: "asc" },
      include: { recipients: { where: { active: true }, select: { name: true }, orderBy: { name: "asc" } } },
    }),
    // One query per team, so a long backlog of one team cannot push the others' drums out of the cap.
    ...kinds.map((k) =>
      prisma.drum.findMany({
        where: { ...scope, status: { in: openStatuses.filter((s) => kindOf(s) === k) } },
        orderBy: { unloadedAt: { sort: "asc", nulls: "last" } },
        take: CAP,
        // Every cycle, oldest first: the last one is the latest, the way the rules engine picks it.
        include: CONCERN_INCLUDE,
      }),
    ),
  ]);
  const drums = perKind.flat();
  const win = readingWindow(drums, now);
  const readings = win ? await tankReadings(win[0], win[1]) : new Map<number, Reading[]>();

  const ids = drums.flatMap((d) => {
    const log = d.curingLogs.at(-1);
    return [d.id, ...(log ? [log.id, ...log.hotSetTests.map((t) => t.id)] : [])];
  });
  const escalations = ids.length
    ? await prisma.escalation.findMany({
        where: { resolvedAt: null, firedAt: { not: null }, objectId: { in: ids } },
        select: { trigger: true, objectId: true, level: true, firedAt: true },
      })
    : [];
  const rulesOf = (trigger: AlertTrigger) => rules.filter((r) => r.trigger === trigger);
  const responsibleOf = (kind: Kind) => rulesOf(OWNER[kind])[0]?.recipients.map((p) => p.name) ?? [];

  const cards = drums
    .map((d) => {
      const log = d.curingLogs.at(-1) ?? null;
      const test = log?.hotSetTests.at(-1) ?? null;
      const req = log?.requisition && log.requisition.status !== "CANCELLED" ? log.requisition : null;
      const a = nextAction(
        d,
        log && {
          curingStartAt: log.curingStartAt,
          curingEndAt: log.curingEndAt,
          plannedCuringHrs: log.plannedCuringHrs == null ? null : Number(log.plannedCuringHrs),
          testDueAt: log.testDueAt,
          testedAt: test?.testedAt ?? null,
          requisitionRaisedAt: req?.raisedAt ?? null,
        },
        now,
        settings,
      );
      // The alert that watches this card, with the object and anchors services/rules/run.ts gives it.
      const watch: { trigger: AlertTrigger; objectId: string } | null =
        a.action === "load"
          ? { trigger: "DRUM_NOT_IN_CURING", objectId: d.id }
          : a.action === "test" && log
            ? { trigger: "TEST_OVERDUE", objectId: log.id }
            : a.action === "requisition" && log
              ? { trigger: "PASSED_NO_REQUISITION", objectId: log.id }
              : d.status === "FAILED" && test
                ? { trigger: "TEST_FAILED", objectId: test.id }
                : null;
      const fired = watch ? escalations.filter((e) => e.trigger === watch.trigger && e.objectId === watch.objectId) : [];
      // Someone has already been informed: the card is late whatever the clock says (e.g. passed, no requisition).
      const tone = fired.length ? ("red" as const) : a.tone;
      // The engine only alerts for drums unloaded after the alerts start date, so only those get a "next" line.
      const alertable = !!settings.alertsEnabledFrom && (d.unloadedAt ?? istDayStart(d.unloadDate)) >= settings.alertsEnabledFrom;
      const ladder =
        watch && (tone === "red" || fired.length)
          ? ladderLevels(
              rulesOf(watch.trigger),
              fired,
              { FROM_UNLOAD: d.unloadedAt, FROM_TEST_DUE: log?.testDueAt, FROM_EVENT: watch.trigger === "TEST_OVERDUE" ? log?.testDueAt : test?.createdAt },
              alertable,
            )
          : [];
      // In curing: which tank, and its latest reading.
      const tank = log && !log.curingEndAt ? tankName(log) : null;
      const n = log ? tankOf(log) : null;
      const last = n ? readings.get(n)?.filter((r) => r.at <= now).at(-1) : null;
      const detail = tank ? [tank, last ? t("tank now {c} °C", { c: Math.round(last.c) }) : null].filter(Boolean).join(" · ") : null;
      return { d, log, req, a: { ...a, tone }, ladder, concerns: drumConcerns(d, readings, now, settings), detail };
    })
    .sort(
      (x, y) =>
        TONE_ORDER[x.a.tone] - TONE_ORDER[y.a.tone] ||
        (x.a.deadline?.getTime() ?? Infinity) - (y.a.deadline?.getTime() ?? Infinity) ||
        (x.a.since?.getTime() ?? Infinity) - (y.a.since?.getTime() ?? Infinity),
    );

  const button = ({ d, log, req, a }: (typeof cards)[number]) => {
    if (a.action === "none") return null;
    const act = ACTIONS[a.action];
    if (!can(user, act.perm)) return null;
    if (a.action === "load") return <Link href={`/curing/new${qs({ drum: d.id })}`} className={BIG_BTN}><Bi text={act.button} stack /></Link>;
    if (!log) return null;
    if (a.action === "endCuring") return <Link href={`/curing/${log.id}/end`} className={BIG_BTN}><Bi text={act.button} stack /></Link>;
    if (a.action === "test") return <Link href={`/tests/new${qs({ log: log.id })}`} className={BIG_BTN}><Bi text={act.button} stack /></Link>;
    if (a.action === "requisition")
      return (
        <ActionForm action={raiseRequisition} submit={pick(act.button, lang)} confirm={t("Raise a requisition for drum {drum}?", { drum: d.drumNo })} className={BIG_FORM}>
          <input type="hidden" name="ids" value={log.id} />
        </ActionForm>
      );
    if (!req || req.status !== "RAISED") return null;
    const n = req._count.curingLogs;
    return (
      <ActionForm
        action={markDispatched}
        submit={pick(act.button, lang)}
        confirm={t("Mark requisition {req} as dispatched? This sends the whole requisition: {which}.", { req: req.reqNo, which: n === 1 ? t("this drum only") : t("all {n} drums on it, not only drum {drum}", { n, drum: d.drumNo }) })}
        className={BIG_FORM}
      >
        <input type="hidden" name="id" value={req.id} />
      </ActionForm>
    );
  };
  const card = (c: (typeof cards)[number]) => (
    <li key={c.d.id}>
      <DrumCard
        drum={{ id: c.d.id, drumNo: c.d.drumNo, line: c.d.line.name, lengthM: c.d.lengthM, party: c.d.party, coreItem: c.d.coreItem, prodOrders: c.d.prodOrders, product: c.d.product }}
        action={c.a}
        actionText={c.a.action === "none" ? (STATUS[c.d.status]?.label ?? c.d.status) : ACTIONS[c.a.action].text}
        now={now}
        ladder={c.ladder}
        concerns={c.concerns}
        detail={c.detail}
      >
        {button(c)}
      </DrumCard>
    </li>
  );
  const red = cards.filter((c) => c.a.tone === "red");
  const amber = cards.filter((c) => c.a.tone === "amber");
  const green = cards.filter((c) => c.a.tone === "green");

  // --- Management strip ---------------------------------------------------------------------
  const stat = (...statuses: DrumStatus[]) => {
    const g = byStatus.filter((b) => statuses.includes(b.status));
    return { drums: g.reduce((s, b) => s + b._count._all, 0), m: g.reduce((s, b) => s + Number(b._sum.lengthM ?? 0), 0) };
  };
  const onTime = compliance(
    unloadedToday.map((d) => ({ unloadedAt: d.unloadedAt, curingStartAt: d.curingLogs[0]?.curingStartAt ?? null, dataError: d.status === "DATA_ERROR" })),
    now,
    settings.curingStartLimitHours,
  );
  const late = stat("MISSING").drums;
  const overdue = stat("TEST_OVERDUE").drums;
  const waiting = stat("PASSED", "REQUISITION_RAISED");
  const tiles = [
    { label: t("{h}-h on time today", { h: settings.curingStartLimitHours }), value: onTime.pct == null ? "–" : fmtPct(onTime.pct), sub: onTime.pct == null ? t("nothing due yet") : t("{n} of {total} drums", { n: onTime.onTime, total: onTime.due }), href: "/office", tone: onTime.pct != null && onTime.pct < 100 ? "text-st-red" : "text-st-green" },
    { label: t("drums late now"), value: late, sub: t("not in tank"), href: `/drums${qs({ status: "MISSING" })}`, tone: late > 0 ? "text-st-red" : "text-slate-900" },
    { label: t("tests overdue"), value: overdue, sub: t("drums"), href: `/drums${qs({ status: "TEST_OVERDUE" })}`, tone: overdue > 0 ? "text-amber-900" : "text-slate-900" },
    { label: t("waiting for Polypark"), value: fmtKm(waiting.m), sub: t("{n} drums passed, not sent", { n: waiting.drums }), href: "/transfers", tone: "text-slate-900" },
    { label: t("pass rate 30 days"), value: fmtPct(passRate(tests.map((x) => x.result))), sub: t("{n} first tests", { n: tests.length }), href: "/tests", tone: "text-slate-900" },
  ];
  // MD / production head / admin see the strip; operators see only their cards (guidelines §4).
  const manager = user.roles.some((r) => r === "MD" || r === "PRODUCTION_HEAD" || r === "ADMIN");
  const team = view === "all" ? t("All teams") : t("{team} team", { team: pick(VIEWS.find((v) => v.view === view)!.label, lang) });
  const people = kinds.length === 1 ? responsibleOf(kinds[0]).join(", ") : "";
  const openTotal = openStatuses.filter((s) => view === "all" || kindOf(s) === view).reduce((s, st) => s + stat(st).drums, 0);

  const heading = (text: string, n: number, dot: string) => (
    <h2 className="mb-3 flex items-center gap-2.5 text-lg font-semibold text-slate-900">
      <span className={`size-3 shrink-0 rounded-full ${dot}`} aria-hidden />
      <Bi text={text} />
      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-sm font-semibold tabular-nums text-slate-700">{n}</span>
    </h2>
  );

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center gap-3 rounded-lg bg-st-navy px-4 py-3 text-white">
        <div className="min-w-0 basis-full sm:basis-auto sm:flex-1">
          <h1 className="text-lg font-bold">
            <Bi text={L.home} />
          </h1>
          <p className="text-[13px] text-white/80">{[team, people, "Sioplas 3 & 4"].filter(Boolean).join(" · ")}</p>
        </div>
        <p className="flex flex-wrap gap-1.5 text-[13px] font-semibold" aria-label={t("Cards by urgency")}>
          <span className="rounded-full bg-red-100 px-3 py-1 text-[#8a1c12]">{t("{n} late", { n: red.length })}</span>
          <span className="rounded-full bg-amber-100 px-3 py-1 text-[#6b4e00]">{t("{n} due soon", { n: amber.length })}</span>
          <span className="rounded-full bg-green-100 px-3 py-1 text-[#145c2a]">{t("{n} OK", { n: green.length })}</span>
        </p>
        <Tour />
      </header>

      {manager && (
        <section aria-labelledby="strip" className="rounded-lg border border-slate-200 bg-white p-3">
          <h2 id="strip" className="mb-2 flex items-center justify-between text-[13px] font-semibold text-slate-900">
            {t("Management strip")}
            <Link href="/office" className="font-medium text-blue-700 underline">{t("Office details")}</Link>
          </h2>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
            {tiles.map((tile) => (
              <Link key={tile.label} href={tile.href} className="block rounded-md bg-slate-50 p-2.5 text-center hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-700">
                <div className={`text-2xl font-bold tabular-nums ${tile.tone}`}>{tile.value}</div>
                <div className="text-xs font-medium text-slate-700">{tile.label}</div>
                <div className="text-xs text-slate-600">{tile.sub}</div>
              </Link>
            ))}
          </div>
        </section>
      )}

      <nav aria-label={t("Team")} className="flex flex-wrap gap-2">
        {VIEWS.map((v) => (
          <Link
            key={v.view}
            href={`/${qs({ view: v.view })}`}
            aria-current={v.view === view ? "page" : undefined}
            className={`flex min-h-12 shrink-0 items-center rounded-full border px-5 text-base font-semibold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${
              v.view === view ? "border-blue-700 bg-blue-700 text-(--on-solid)" : "border-slate-300 bg-white text-slate-800 hover:bg-slate-100"
            }`}
          >
            <Bi text={v.label} />
          </Link>
        ))}
      </nav>

      {cards.length < openTotal && (
        <p className="text-sm text-slate-600">
          {t("Showing {n} of {total} open drums (the oldest unloads first).", { n: cards.length, total: openTotal })} <Link href="/drums" className="font-medium text-blue-700 underline">{t("See all drums")}</Link>
        </p>
      )}

      {cards.length > 0 && red.length + amber.length === 0 && (
        <div role="status" className="rounded-xl border border-green-300 bg-green-50 p-6 text-center text-green-900">
          <div className="text-2xl font-bold">
            <span aria-hidden>✓ </span>
            <Bi text={L.allOk} />
          </div>
          <p className="mt-1 text-base">{t("Nothing is late or due soon right now.")}</p>
        </div>
      )}

      {red.length > 0 && (
        <section>
          {heading(L.actNow, red.length, "bg-red-600")}
          <ul className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">{red.map(card)}</ul>
        </section>
      )}
      {amber.length > 0 && (
        <section>
          {heading(L.dueSoon, amber.length, "bg-amber-500")}
          <ul className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">{amber.map(card)}</ul>
        </section>
      )}
      {green.length > 0 ? (
        // Folded away so the urgent cards are not buried; opening it shows the drums that are on time.
        <details className="rounded-xl border border-slate-200 bg-white">
          <summary className="flex min-h-14 cursor-pointer items-center gap-2.5 px-4 text-lg font-semibold text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-700">
            <span className="size-3 shrink-0 rounded-full bg-green-600" aria-hidden />
            <Bi text={L.allOk} /> <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-sm font-semibold tabular-nums text-slate-700">{green.length}</span>
            <span className="ml-auto text-sm font-medium text-blue-700 underline">{t("Show")}</span>
          </summary>
          <div className="space-y-3 p-3">
            <ul className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">{green.slice(0, GREEN_SHOWN).map(card)}</ul>
            {green.length > GREEN_SHOWN && (
              <p className="text-sm text-slate-600">
                {t("and {n} more that are on time.", { n: green.length - GREEN_SHOWN })} <Link href="/drums" className="font-medium text-blue-700 underline">{t("See all drums")}</Link>
              </p>
            )}
          </div>
        </details>
      ) : (
        cards.length === 0 && <EmptyState>{t("No open drums for this team")}</EmptyState>
      )}
    </div>
  );
}
