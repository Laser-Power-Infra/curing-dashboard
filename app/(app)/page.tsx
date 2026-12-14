// Operator home: "what to do now" – one card per open drum, the late ones first. Office numbers live at /office.
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { DrumStatus, type AlertTrigger } from "@/generated/prisma/enums";
import { can, viewer, type Perm, type SessionUser } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { drumScope, notCovered } from "@/lib/scope";
import { fmtKm, fmtPct, istDay, istDayStart } from "@/lib/format";
import { L } from "@/lib/labels";
import { kindOf, nextAction, type Action, type Kind } from "@/lib/next-action";
import { compliance, passRate } from "@/services/rules";
import { EmptyState, SEG, segItem, STATUS } from "@/components/ui";
import { Icon } from "@/components/ui/icons";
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
  const sp = await searchParams;
  const asked = one(sp.view);
  const view = VIEWS.find((v) => v.view === asked)?.view ?? defaultView(user);
  const now = new Date();
  const today = istDay(now);
  const lines = await prisma.line.findMany({ where: { inScope: true }, orderBy: { name: "asc" } });
  const line = lines.find((l) => l.code === one(sp.line));
  const scope = drumScope(line?.code);
  const kinds = (["curing", "lab", "transfer"] as const).filter((k) => view === "all" || view === k);
  const openStatuses = Object.values(DrumStatus).filter((s) => s !== "SENT" && s !== "NOT_CURING_ITEM");

  const [settings, byStatus, waitingAgg, unloadedToday, tests, rules, ...perKind] = await Promise.all([
    getSettings(),
    prisma.drum.groupBy({ by: ["status"], where: scope, _count: { _all: true }, _sum: { lengthM: true } }),
    prisma.drum.aggregate({ where: { ...scope, ...notCovered, status: { in: ["PASSED", "REQUISITION_RAISED"] } }, _count: { _all: true }, _sum: { lengthM: true } }),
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
        where: { ...scope, ...(k === "transfer" && notCovered), status: { in: openStatuses.filter((s) => kindOf(s) === k) } },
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
  const waiting = { drums: waitingAgg._count._all, m: Number(waitingAgg._sum.lengthM ?? 0) };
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
      <span className={`size-2.5 shrink-0 rounded-full ${dot}`} aria-hidden />
      <Bi text={text} />
      <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-xs font-medium tabular-nums text-slate-700">{n}</span>
    </h2>
  );
  // The three urgency counts, as the summary strip on top.
  const counts = [
    { label: L.actNow, n: red.length, icon: "alert", ink: red.length ? "text-red-600" : "text-slate-900", mark: "text-red-600" },
    { label: L.dueSoon, n: amber.length, icon: "clock", ink: "text-slate-900", mark: "text-st-amber" },
    { label: L.allOk, n: green.length, icon: "check", ink: "text-blue-700", mark: "text-blue-700" },
  ] as const;
  const feed = "flex flex-col gap-3";

  return (
    <div className="flex max-w-[1360px] flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-xl leading-7 font-semibold text-slate-900 md:text-2xl md:leading-8">
            <Bi text={L.home} />
          </h1>
          <p className="mt-1 text-sm text-slate-600">{[team, people, line?.name ?? lines.map((l) => l.name).join(" & ")].filter(Boolean).join(" · ")}</p>
        </div>
        <Tour />
      </header>

      <section aria-label={t("Cards by urgency")} className="grid grid-cols-3 gap-2 md:gap-4">
        {counts.map((c) => (
          <article key={c.label} className="flex flex-col justify-between gap-2 rounded-lg border border-slate-200 bg-white p-3 shadow-sm md:p-4">
            <header className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-medium text-slate-600">
                <Bi text={c.label} />
              </h2>
              <Icon name={c.icon} className={`size-[18px] ${c.mark}`} />
            </header>
            <span className={`font-(family-name:--font-outfit) text-3xl leading-9 font-bold tabular-nums md:text-4xl md:leading-[42px] ${c.ink}`}>{c.n}</span>
          </article>
        ))}
      </section>

      {manager && (
        <section aria-labelledby="strip" className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
          <h2 id="strip" className="mb-3 flex items-center justify-between text-base font-semibold text-slate-900">
            {t("Management strip")}
            <Link href="/office" className="text-sm font-medium text-blue-700 hover:underline">{t("Office details")}</Link>
          </h2>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
            {tiles.map((tile) => (
              <Link key={tile.label} href={tile.href} className="flex flex-col gap-0.5 rounded-md bg-slate-100 p-3 transition-colors hover:bg-slate-200 focus-visible:outline-2 focus-visible:outline-blue-700">
                <div className="text-xs font-medium text-slate-600">{tile.label}</div>
                <div className={`font-(family-name:--font-outfit) text-2xl font-bold tabular-nums ${tile.tone}`}>{tile.value}</div>
                <div className="text-xs text-slate-600">{tile.sub}</div>
              </Link>
            ))}
          </div>
        </section>
      )}

      <nav aria-label={t("Team")} className={SEG}>
        {VIEWS.map((v) => (
          <Link key={v.view} href={`/${qs({ view: v.view, line: line?.code })}`} aria-current={v.view === view ? "page" : undefined} className={segItem(v.view === view)}>
            <Bi text={v.label} />
          </Link>
        ))}
      </nav>

      {lines.length > 1 && (
        <nav aria-label={t("Line")} className={SEG}>
          {[undefined, ...lines].map((l) => (
            <Link key={l?.code ?? "all"} href={`/${qs({ view: asked && view, line: l?.code })}`} aria-current={l?.code === line?.code ? "page" : undefined} className={segItem(l?.code === line?.code)}>
              {l?.name ?? t("All lines")}
            </Link>
          ))}
        </nav>
      )}

      {cards.length < openTotal && (
        <p className="text-sm text-slate-600">
          {t("Showing {n} of {total} open drums (the oldest unloads first).", { n: cards.length, total: openTotal })} <Link href="/drums" className="font-medium text-blue-700 underline">{t("See all drums")}</Link>
        </p>
      )}

      {cards.length > 0 && red.length + amber.length === 0 && (
        <div role="status" className="flex flex-col items-center rounded-lg border border-slate-200 bg-white p-8 text-center shadow-sm">
          <Icon name="check" className="mb-2 size-8 text-blue-700" />
          <div className="font-(family-name:--font-outfit) text-lg font-semibold text-slate-900">
            <Bi text={L.allOk} />
          </div>
          <p className="mt-1 text-sm text-slate-600">{t("Nothing is late or due soon right now.")}</p>
        </div>
      )}

      {red.length > 0 && (
        <section>
          {heading(L.actNow, red.length, "bg-red-600")}
          <ul className={feed}>{red.map(card)}</ul>
        </section>
      )}
      {amber.length > 0 && (
        <section>
          {heading(L.dueSoon, amber.length, "bg-st-amber")}
          <ul className={feed}>{amber.map(card)}</ul>
        </section>
      )}
      {green.length > 0 ? (
        // Folded away so the urgent cards are not buried; opening it shows the drums that are on time.
        <details className="group overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
          <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 hover:bg-slate-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-700 md:px-5 [&::-webkit-details-marker]:hidden">
            <span className="size-2.5 shrink-0 rounded-full bg-blue-700" aria-hidden />
            <span className="text-base font-semibold text-slate-900">
              <Bi text={L.allOk} />
            </span>
            <span className="rounded-full bg-green-100 px-2 py-0.5 font-mono text-xs font-medium tabular-nums text-green-800">{green.length}</span>
            <span className="ml-auto flex items-center gap-1.5 text-sm font-medium text-blue-700">
              {t("Show")}
              <Icon name="chevron" className="size-5 transition-transform group-open:rotate-180" />
            </span>
          </summary>
          <div className="space-y-3 border-t border-slate-200 bg-slate-50 p-3 md:p-4">
            <ul className={feed}>{green.slice(0, GREEN_SHOWN).map(card)}</ul>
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
