// The drum's journey as seven labelled pills joined by a line (guidelines §4): done = light green, current = solid, late = red, future = grey.
// Server-safe (no hooks), so any page can use it.
import { L } from "@/lib/labels";
import { getLang, pick, translate } from "@/lib/i18n";

export const JOURNEY = [L.unloaded, L.inTank, L.curingDone, L.tested, L.passed, L.requisition, L.sent] as const;
const SHORT = ["Unloaded", "In tank", "Cured", "Tested", "Passed", "Requisition", "Sent"];

/**
 * `current` = index of the step the drum is waiting for (steps before it are done; 7 = all done).
 * `late` = index of the step that is late, if any.
 */
export async function StepBar({ current, late }: { current: number; late?: number | null }) {
  const lang = await getLang();
  const t = translate(lang);
  const done = current >= JOURNEY.length;
  const isLate = late === current;
  return (
    <ol
      className="flex flex-wrap items-center gap-x-1.5 gap-y-1"
      aria-label={done ? t("Journey complete") : t(isLate ? "Step {n} of {total}: {step}, late" : "Step {n} of {total}: {step}", { n: current + 1, total: JOURNEY.length, step: t(SHORT[current]) })}
    >
      {SHORT.map((label, i) => {
        const look = i < current ? "bg-green-100 text-green-800" : i === current ? (isLate ? "bg-red-100 text-red-800 ring-1 ring-red-400" : "bg-blue-700 text-(--on-solid)") : "bg-slate-100 text-slate-600";
        const line = i > current ? "bg-slate-300" : i === current && isLate ? "bg-red-400" : "bg-blue-600";
        return (
          <li key={label} title={pick(JOURNEY[i], lang)} aria-current={i === current ? "step" : undefined} className="flex items-center gap-1.5">
            {i > 0 && <span className={`h-px w-3 ${line}`} aria-hidden />}
            <span className={`rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${look}`}>{t(label)}</span>
          </li>
        );
      })}
    </ol>
  );
}
