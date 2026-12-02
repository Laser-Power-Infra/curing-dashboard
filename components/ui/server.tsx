// Shared pieces that carry text and so read the language (server components only; client code imports ./index or ./client).
import { getLang, getT, pick } from "@/lib/i18n";
import { sizeTag } from "@/lib/format";
import { L } from "@/lib/labels";
import { Chip, STATUS, type Tone } from "@/components/ui";

/** A "Hinglish / English" pair from lib/labels.ts or STATUS, shown in the chosen language. `stack` is kept for callers; one language needs no second line. */
export async function Bi({ text }: { text: string; stack?: boolean }) {
  return <>{pick(text, await getLang())}</>;
}

/** `<StatusChip status={drum.status} />` */
export async function StatusChip({ status }: { status: string | null | undefined }) {
  if (!status) return <span className="text-slate-400">–</span>;
  const s = STATUS[status] ?? { label: status, tone: "grey" as Tone };
  return <Chip tone={s.tone}>{pick(s.label, await getLang())}</Chip>;
}

// --- Who the drum is for and what it is (Party, item code, item name, size) ---------------------
/** Pass the linked drum (with `product` selected for the item code), or null for a row not linked to a drum. */
export async function DrumInfo({ drum, compact }: { drum: { party: string | null; coreItem: string; product?: { code: string | null } | null } | null | undefined; compact?: boolean }) {
  const t = await getT();
  if (!drum) return <span className="text-slate-500">{t(L.notLinked)}</span>;
  const size = sizeTag(drum.coreItem);
  return (
    <div className={`text-sm leading-5 ${compact ? "" : "min-w-40"}`}>
      <div className="font-medium text-slate-900">{drum.party ?? t("Party not given")}</div>
      <div className="text-slate-700">{drum.coreItem}</div>
      <div className={`mt-0.5 flex flex-wrap items-center gap-1 text-xs text-slate-600 ${compact ? "justify-end" : ""}`}>
        {drum.product?.code && <span>{drum.product.code}</span>}
        {size && <Chip tone="blue">{size}</Chip>}
      </div>
    </div>
  );
}
