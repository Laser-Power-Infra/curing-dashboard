// One drum on the operator home (guidelines §4): action + time, drum line, party line, trigger, step bar,
// concerns, alerts, and one big button in the card's colour.
import Link from "next/link";
import type { ReactNode } from "react";
import { fmtDuration, fmtM, fmtTime, hoursBetween, sizeTag } from "@/lib/format";
import { type NextAction } from "@/lib/next-action";
import type { Concern } from "@/lib/concerns";
import { Bi } from "@/components/ui/server";
import { getT, say, type T } from "@/lib/i18n";
import { ConcernLine } from "@/components/concerns";
import { Countdown } from "./countdown";
import { Ladder, type LadderLevel } from "./ladder";
import { StepBar } from "./step-bar";

const LOOK = {
  red: { word: "LATE", frame: "border-st-red bg-red-50", head: "text-st-red", btn: "[&_a]:bg-st-red [&_a:hover]:bg-st-red [&_button]:bg-st-red [&_button:hover]:bg-st-red" },
  amber: { word: "DUE IN", frame: "border-st-amber bg-amber-50", head: "text-amber-900", btn: "[&_a]:bg-st-amber [&_a:hover]:bg-st-amber [&_button]:bg-st-amber [&_button:hover]:bg-st-amber [&_a]:text-black [&_button]:text-black" },
  green: { word: "ON TIME", frame: "border-st-green bg-green-50", head: "text-st-green", btn: "[&_a]:bg-st-green [&_a:hover]:bg-st-green [&_button]:bg-st-green [&_button:hover]:bg-st-green" },
};

/** Big, thumb-sized button look for links. The card recolours it to its own tone. */
export const BIG_BTN =
  "flex min-h-12 w-full items-center justify-center rounded-lg bg-blue-700 px-5 py-2 text-center text-base font-semibold text-(--on-solid) transition hover:brightness-95 active:translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700";
/** The same look for the submit button inside an <ActionForm className={BIG_FORM}> (its own button class cannot be changed). */
export const BIG_FORM = "[&_button]:min-h-12 [&_button]:w-full [&_button]:rounded-lg [&_button]:px-5 [&_button]:text-base [&_button]:font-semibold [&>div]:mt-0";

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
    <article className={`flex h-full flex-col gap-2.5 rounded-lg border border-l-[6px] p-4 ${look.frame}`}>
      <p className={`text-[17px] leading-6 font-bold ${look.head}`}>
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
        )}{" "}
        · <Bi text={actionText} />
      </p>

      <div>
        <p className="text-[15px] leading-6 font-semibold text-slate-900">
          <Link href={`/drums/${drum.id}`} className="underline decoration-slate-400 underline-offset-2 hover:decoration-slate-700 focus-visible:outline-2 focus-visible:outline-blue-700">
            {t("Drum {no}", { no: drum.drumNo })}
          </Link>
          {[drum.line, size, fmtM(drum.lengthM)].filter(Boolean).map((s) => ` · ${s}`)}
        </p>
        <p className="text-[13px] leading-5 text-slate-600">
          {t("Party: {party} · Item: {item}", { party: drum.party ?? t("not given"), item: drum.product?.code ?? drum.coreItem })}
          {drum.prodOrders.length ? ` · ${t("Order {orders}", { orders: drum.prodOrders.join(", ") })}` : ""}
        </p>
      </div>

      <p className="text-sm text-slate-800">
        {say(t, a.triggerMsg, a.trigger)}
        {late && a.deadline && <span className="font-semibold text-st-red"> → {t("now {time}", { time: fmtTime(now) })}</span>}
        {detail ? ` · ${detail}` : ""}
      </p>

      {curing && (
        <div className="flex items-center gap-3">
          <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-valuenow={Math.round(curing.got * 10) / 10} aria-valuemax={curing.of} aria-label={t("Curing hours done")}>
            <div className={`h-full rounded-full ${late ? "bg-st-red" : a.tone === "amber" ? "bg-st-amber" : "bg-st-blue"}`} style={{ width: `${Math.min(100, (curing.got / curing.of) * 100)}%` }} />
          </div>
          <span className="shrink-0 text-[13px] text-slate-700 tabular-nums">
            {t("{done} of {total}", { done: fmtDuration(curing.got), total: fmtDuration(curing.of) })}
          </span>
        </div>
      )}

      <StepBar current={a.step} late={late ? a.step : null} />

      <ConcernLine list={concerns} />

      {waitOnly ? (
        <p className="text-[13px] text-slate-700">{t("No action needed now. Next: end curing at {time}.", { time: a.deadline ? fmtTime(a.deadline) : "–" })}</p>
      ) : (
        <div className="mt-auto flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <Ladder levels={ladder} now={now} />
          {children && <div className={`sm:ml-auto sm:w-56 sm:shrink-0 ${look.btn}`}>{children}</div>}
        </div>
      )}
    </article>
  );
}
