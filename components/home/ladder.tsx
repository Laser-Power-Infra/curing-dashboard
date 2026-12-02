// Who has been told about a late drum, and who is told next. Server-safe.
import type { EscalationAnchor } from "@/generated/prisma/enums";
import type { Anchors } from "@/services/rules/decide";
import { when } from "@/lib/next-action";
import { getT } from "@/lib/i18n";

export type LadderLevel = { level: number; names: string[]; at: Date | null; fired: boolean };
export type LadderRule = { level: number; anchor: EscalationAnchor; delayMinutes: number; recipients: { name: string }[] };

/**
 * `rules` = the active EscalationRule rows of ONE trigger. `fired` = this object's open Escalation rows of that trigger.
 * Returns the fired levels, then the lowest level not fired yet (at anchor + delay) when `withNext` is set.
 */
export function ladderLevels(rules: LadderRule[], fired: { level: number; firedAt: Date | null }[], anchors: Anchors, withNext = true): LadderLevel[] {
  const names = (level: number) => rules.find((r) => r.level === level)?.recipients.map((p) => p.name) ?? [];
  const done = [...fired].sort((a, b) => a.level - b.level).map((f) => ({ level: f.level, names: names(f.level), at: f.firedAt, fired: true }));
  const next = [...rules].sort((a, b) => a.level - b.level).find((r) => anchors[r.anchor] && !fired.some((f) => f.level === r.level));
  const anchor = next && anchors[next.anchor];
  return next && anchor && withNext
    ? [...done, { level: next.level, names: names(next.level), at: new Date(anchor.getTime() + next.delayMinutes * 60_000), fired: false }]
    : done;
}

export async function Ladder({ levels, now }: { levels: LadderLevel[]; now: Date }) {
  if (!levels.length) return null;
  const t = await getT();
  // "Alerts: ✔ Kuntal 15:10 · ⏳ Mukesh at 17:10" – who has been told (with time) and who is next.
  return (
    <p className="text-[13px] leading-5 text-slate-700" aria-label={t("Who has been informed")}>
      {t("Alerts:")}{" "}
      {levels.map((l, i) => {
        const who = l.names.join(" + ") || t("Level {n}", { n: l.level });
        return (
          <span key={l.level}>
            {i ? " · " : ""}
            {l.fired ? (
              <span className="text-green-800">
                <span aria-hidden>✔ </span>
                <span className="sr-only">{t("informed")} </span>
                {who}
                {l.at ? ` ${when(l.at, now)}` : ""}
              </span>
            ) : (
              <span className="text-amber-900">
                <span aria-hidden>⏳ </span>
                {l.at ? t("next {who} at {time}", { who, time: when(l.at, now) }) : t("next {who}", { who })}
              </span>
            )}
          </span>
        );
      })}
    </p>
  );
}
