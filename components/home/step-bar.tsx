// The drum's journey as seven labelled pills (guidelines §4): done = green, current = highlighted, late = red, future = grey.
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
      className="flex flex-wrap gap-1.5"
      aria-label={done ? t("Journey complete") : t(isLate ? "Step {n} of {total}: {step}, late" : "Step {n} of {total}: {step}", { n: current + 1, total: JOURNEY.length, step: t(SHORT[current]) })}
    >
      {SHORT.map((label, i) => {
        const look =
          i < current
            ? "bg-st-green text-(--on-solid)"
            : i === current
              ? isLate
                ? "bg-st-red text-(--on-solid)"
                : "bg-st-blue text-(--on-solid)"
              : "bg-slate-200 text-slate-600";
        return (
          <li key={label} title={pick(JOURNEY[i], lang)} aria-current={i === current ? "step" : undefined} className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${look}`}>
            {t(label)}
          </li>
        );
      })}
    </ol>
  );
}
