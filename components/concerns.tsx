// The six concern checks on screen: a one-line summary for cards, the full checklist for the drum detail,
// and reason pills for the failure analysis. Server-safe.
import type { ReactNode } from "react";
import type { Concern, Level, Reading } from "@/lib/concerns";
import { TEMP_OK_C } from "@/lib/concerns";
import { Bi } from "@/components/ui/server";
import { getT, say } from "@/lib/i18n";

const MARK: Record<Level, string> = { ok: "✔", warn: "!", bad: "✖", na: "–" };
const TEXT: Record<Level, string> = { ok: "text-green-800", warn: "text-amber-900", bad: "text-red-800", na: "text-slate-600" };
const ROW: Record<Level, string> = { ok: "bg-green-50", warn: "bg-amber-50", bad: "bg-red-50", na: "bg-slate-100" };
const OK_SHORT: Record<Concern["n"], string> = { 1: "Loaded on time", 2: "Temp OK", 3: "Hours OK", 4: "Recipe OK", 5: "Not sent early", 6: "Test OK" };

/** "Concerns: Loaded on time ✔ · Temp OK ✔ · Reading gap 6 h" – only the checks that apply yet. */
export async function ConcernLine({ list }: { list: Concern[] }) {
  const t = await getT();
  const shown = list.filter((c) => c.level !== "na" && !(c.n === 5 && c.level === "ok"));
  if (!shown.length) return null;
  return (
    <p className="text-[13px] leading-5 text-slate-700">
      {t("Concerns:")}{" "}
      {shown.map((c, i) => (
        <span key={c.n} className={`${TEXT[c.level]} font-medium`}>
          {i ? " · " : ""}
          {c.level === "ok" ? `${t(OK_SHORT[c.n])} ✔` : say(t, c.reasonMsg, c.reason!)}
        </span>
      ))}
    </p>
  );
}

/** Small coloured pills, e.g. on the failure analysis list. */
export async function ReasonPills({ list }: { list: Concern[] }) {
  const t = await getT();
  return (
    <span className="flex flex-wrap gap-1.5">
      {list
        .filter((c) => c.reason && c.reason !== "Fail" && c.n !== 5)
        .map((c) => (
          <span key={c.n} className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${c.level === "bad" ? "bg-red-50 text-red-800" : "bg-amber-50 text-amber-900"}`}>
            {say(t, c.reasonMsg, c.reason!)}
          </span>
        ))}
    </span>
  );
}

/** Mini line of the tank temperature during the curing window, with the 90 °C line. */
export async function TempLine({ readings, from, to }: { readings: Reading[]; from: Date; to: Date }) {
  const t = await getT();
  const pts = readings.filter((r) => r.at >= from && r.at <= to);
  if (pts.length < 2) return null;
  const W = 300, H = 70, lo = Math.min(84, ...pts.map((p) => p.c)) - 2, hi = Math.max(TEMP_OK_C + 5, ...pts.map((p) => p.c)) + 2;
  const x = (d: Date) => ((d.getTime() - from.getTime()) / Math.max(1, to.getTime() - from.getTime())) * W;
  const y = (c: number) => H - ((c - lo) / (hi - lo)) * H;
  return (
    <svg viewBox={`0 0 ${W} ${H + 12}`} className="mt-2 h-24 w-full max-w-md" role="img" aria-label={t("Tank temperature during curing: {n} readings", { n: pts.length })}>
      <line x1={0} x2={W} y1={y(TEMP_OK_C)} y2={y(TEMP_OK_C)} stroke="currentColor" strokeDasharray="4 3" className="text-slate-500" />
      <text x={W} y={y(TEMP_OK_C) + 11} textAnchor="end" className="fill-green-800 text-[12px]">{t("{c} °C line", { c: TEMP_OK_C })}</text>
      <polyline points={pts.map((p) => `${x(p.at)},${y(p.c)}`).join(" ")} fill="none" strokeWidth={2} className="stroke-amber-900" />
      {pts.map((p) => (
        <circle key={p.at.getTime()} cx={x(p.at)} cy={y(p.c)} r={2.5} className={p.c < TEMP_OK_C ? "fill-red-700" : "fill-amber-900"}>
          <title>{`${p.c} °C`}</title>
        </circle>
      ))}
    </svg>
  );
}

/** The six checks as coloured rows (drum detail). `extra` adds content under a row, e.g. the TempLine under check 2. */
export async function ConcernChecklist({ list, extra }: { list: Concern[]; extra?: Partial<Record<Concern["n"], ReactNode>> }) {
  const t = await getT();
  return (
    <ol className="space-y-2">
      {list.map((c) => (
        <li key={c.n} className={`grid gap-1 rounded-md px-3 py-2.5 sm:grid-cols-[14rem_1fr] sm:gap-4 ${ROW[c.level]}`}>
          <span className={`text-sm font-semibold ${TEXT[c.level]}`}>
            <span aria-hidden>{MARK[c.level]} </span>
            <span className="sr-only">{t(c.level === "ok" ? "OK:" : c.level === "bad" ? "Problem:" : c.level === "warn" ? "Check:" : "Not yet:")} </span>
            {c.n}. <Bi text={c.name} />
          </span>
          <span className="text-sm text-slate-900">
            {say(t, c.textMsg, c.text)}
            {extra?.[c.n]}
          </span>
        </li>
      ))}
    </ol>
  );
}
