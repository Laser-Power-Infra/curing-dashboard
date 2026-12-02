// One drum on the operator home (guidelines §4): action + time, drum line, party line, trigger, step bar,
// concerns, alerts, and one big button. The card is neutral; its urgency is the coloured chip and the action line.
import Link from "next/link";
import type { ReactNode } from "react";
import { fmtDuration, fmtM, fmtTime, hoursBetween, sizeTag } from "@/lib/format";
import { type NextAction } from "@/lib/next-action";
import type { Concern } from "@/lib/concerns";
import { Bi } from "@/components/ui/server";
import { Icon } from "@/components/ui/icons";
import { getT, say, type T } from "@/lib/i18n";
import { ConcernLine } from "@/components/concerns";
import { Countdown } from "./countdown";
import { Ladder, type LadderLevel } from "./ladder";
import { StepBar } from "./step-bar";

const LOOK = {
  red: { word: "LATE", chip: "bg-red-100 text-red-800", head: "text-st-red", icon: "alert" },
  amber: { word: "DUE IN", chip: "bg-amber-100 text-amber-900", head: "text-st-amber", icon: "clock" },
  green: { word: "ON TIME", chip: "bg-green-100 text-green-800", head: "text-st-green", icon: "check" },
} as const;

/** Big, thumb-sized button look for links. */
export const BIG_BTN =
  "flex min-h-12 w-full items-center justify-center rounded-md bg-blue-700 px-5 py-2 text-center text-base font-semibold text-(--on-solid) transition-colors hover:bg-blue-600 active:translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700";
/** The same look for the submit button inside an <ActionForm className={BIG_FORM}> (its own button class cannot be changed). */
export const BIG_FORM = "[&_button]:min-h-12 [&_button]:w-full [&_button]:rounded-md [&_button]:px-5 [&_button]:text-base [&_button]:font-semibold [&>div]:mt-0";

/** "5 h 20 m", or whole days once past two days ("30 days"). */
const waited = (t: T, h: number) => (h >= 48 ? t("{n} days", { n: Math.floor(h / 24) }) : fmtDuration(h));

export async function DrumCard({
  drum,
  action: a,
  actionText,
  now,
  ladder,
  concerns,
  detail,
  children,
}: {
  drum: { id: string; drumNo: string; line: string; lengthM: number | { toString(): string }; party: string | null; coreItem: string; prodOrders: string[]; product?: { code: string | null } | null };
  action: NextAction;
  /** The job in words, e.g. "Tank mein daalein / Put in tank". */
  actionText: string;
  now: Date;
  ladder: LadderLevel[];
  concerns: Concern[];
  /** Extra words after the trigger, e.g. "Water Tank 2 · tank now 91 °C". */
  detail?: string | null;
  /** The big button, or nothing when this user may not do the step. */
  children?: ReactNode;
}) {
  const t = await getT();
  const look = LOOK[a.tone];
  const late = a.tone === "red";
  // Curing running: show how far along the recipe hours it is.
  const curing = a.action === "endCuring" && a.deadline && a.since ? { got: hoursBetween(a.since, now), of: hoursBetween(a.since, a.deadline) } : null;
  // Taking a drum out before its recipe hours makes it under-cured, so an on-time curing card has no button.
  const waitOnly = a.action === "endCuring" && a.tone === "green";
  const size = sizeTag(drum.coreItem);
  return (
    <article className="flex h-full flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm transition-colors hover:border-blue-600 md:p-5">
      <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="flex min-w-0 flex-1 basis-72 flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${look.chip}`}>
              <Icon name={look.icon} className="size-3.5" />
              {a.deadline ? (
                <>
                  {t(late ? (a.deadline <= now ? "LATE" : "ACT NOW · DUE IN") : a.tone === "amber" ? "DUE IN" : "ON TIME")} <Countdown deadline={a.deadline.getTime()} now={now.getTime()} />
                  {a.tone === "green" && ` ${t("left")}`}
                </>
              ) : a.since ? (
                <>
                  {t(late ? "LATE" : look.word)} · {t("{time} waiting", { time: waited(t, hoursBetween(a.since, now)) })}
                </>
              ) : (
                t(look.word)
              )}
            </span>
            <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-medium text-slate-600">{drum.line}</span>
            {drum.prodOrders.length > 0 && <span className="font-mono text-xs font-medium text-slate-600">{t("Order {orders}", { orders: drum.prodOrders.join(", ") })}</span>}
          </div>
          <h3 className="text-lg leading-6 font-semibold text-slate-900">
            <Link href={`/drums/${drum.id}`} className="underline decoration-slate-300 underline-offset-4 hover:decoration-blue-700 focus-visible:outline-2 focus-visible:outline-blue-700">
              {t("Drum {no}", { no: drum.drumNo })}
            </Link>
            {[size, fmtM(drum.lengthM)].filter(Boolean).map((s) => ` · ${s}`)}
          </h3>
          <p className={`text-[15px] leading-5 font-semibold ${look.head}`}>
            <Bi text={actionText} />
          </p>
          <p className="text-[13px] leading-[18px] text-slate-600">{t("Party: {party} · Item: {item}", { party: drum.party ?? t("not given"), item: drum.product?.code ?? drum.coreItem })}</p>
        </div>
        {children && !waitOnly && <div className="w-full shrink-0 sm:w-56">{children}</div>}
      </header>

      <p className="text-sm text-slate-800">
        {say(t, a.triggerMsg, a.trigger)}
        {late && a.deadline && <span className="font-semibold text-st-red"> → {t("now {time}", { time: fmtTime(now) })}</span>}
        {detail ? ` · ${detail}` : ""}
      </p>

      {curing && (
        <div className="flex items-center gap-3">
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={Math.round(curing.got * 10) / 10} aria-valuemax={curing.of} aria-label={t("Curing hours done")}>
            <div className={`h-full rounded-full ${late ? "bg-st-red" : a.tone === "amber" ? "bg-st-amber" : "bg-blue-700"}`} style={{ width: `${Math.min(100, (curing.got / curing.of) * 100)}%` }} />
          </div>
          <span className="shrink-0 font-mono text-xs text-slate-700 tabular-nums">
            {t("{done} of {total}", { done: fmtDuration(curing.got), total: fmtDuration(curing.of) })}
          </span>
        </div>
      )}

      <div className="mt-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-slate-200 pt-3">
        <StepBar current={a.step} late={late ? a.step : null} />
        <ConcernLine list={concerns} />
      </div>

      {waitOnly ? <p className="text-[13px] text-slate-700">{t("No action needed now. Next: end curing at {time}.", { time: a.deadline ? fmtTime(a.deadline) : "–" })}</p> : <Ladder levels={ladder} now={now} />}
    </article>
  );
}
