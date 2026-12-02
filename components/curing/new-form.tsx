"use client";
import { useEffect, useState } from "react";
import { Banner, Button, Chip, Field, Input, Select, Textarea } from "@/components/ui";
import { FormMessage } from "@/components/ui/client";
import { fmtDateTime, fmtDuration, parseIstInput } from "@/lib/format";
import { useSave } from "@/hooks/use-save";
import { createCuring, lookupRecipe } from "@/actions/curing";
import { useT } from "@/components/i18n";

type DrumRow = { id: string; drumNo: string; line: string; unload: string; item: string; length: string; gridEntryId: string; productId: string | null; recure: boolean };
type Recipe = Awaited<ReturnType<typeof lookupRecipe>>;

export function NewCuringForm({ drums, initialDrumId, units, compounds, now }: {
  drums: DrumRow[];
  initialDrumId: string;
  units: { id: string; name: string }[];
  compounds: string[];
  now: string;
}) {
  const t = useT();
  const [state, save, pending] = useSave(createCuring);
  const err = state?.fieldErrors ?? {};
  const [q, setQ] = useState("");
  const [drumId, setDrumId] = useState(initialDrumId);
  const [compound, setCompound] = useState("");
  const [start, setStart] = useState(now);
  const [looked, setLooked] = useState<{ key: string; recipe: Recipe } | null>(null);

  const drum = drums.find((d) => d.id === drumId);
  const productId = drum?.productId;
  const key = `${compound.trim()}|${productId}`;
  useEffect(() => {
    if (!compound.trim() || !productId) return;
    const timer = setTimeout(() => lookupRecipe(compound, productId).then((recipe) => setLooked({ key, recipe })), 300);
    return () => clearTimeout(timer);
  }, [compound, productId, key]);
  // undefined = nothing to show yet; null = no approved recipe
  const recipe = !drum || !compound.trim() ? undefined : !productId ? null : looked?.key === key ? looked.recipe : undefined;

  const startAt = parseIstInput(start);
  const endAt = recipe && startAt ? new Date(startAt.getTime() + recipe.approvedCuringHrs * 3_600_000) : null;
  const needle = q.trim().toLowerCase();
  const shown = drums.filter((d) => d.id === drumId || !needle || `${d.drumNo} ${d.gridEntryId} ${d.item} ${d.line}`.toLowerCase().includes(needle));

  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); save(e.currentTarget); }} className="max-w-2xl space-y-4">
      <fieldset>
        <legend className="mb-1 text-sm font-medium text-slate-800">{t("Drum – oldest unload first")}</legend>
        <Input aria-label={t("Find a drum by drum no, Grid / ERP ID or item")} type="search" placeholder={t("Find drum no, Grid / ERP ID or item")} value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="mt-2 max-h-80 space-y-2 overflow-y-auto">
          {shown.map((d) => (
            <label key={d.id} className="flex min-h-11 cursor-pointer items-start gap-3 rounded-md border border-slate-300 bg-white p-3 text-sm has-[:checked]:border-blue-700 has-[:checked]:bg-blue-50">
              <input type="radio" name="drumId" value={d.id} checked={d.id === drumId} onChange={() => setDrumId(d.id)} className="mt-0.5 size-5" />
              <span>
                <span className="font-semibold text-slate-900">{t("Drum {no}", { no: d.drumNo })}</span> · {d.line} · {d.unload} {d.recure && <Chip tone="red">{t("Re-cure")}</Chip>}
                <span className="block text-slate-600">{d.item} · {d.length} · {t("Grid / ERP ID {id}", { id: d.gridEntryId })}</span>
              </span>
            </label>
          ))}
        </div>
        {err.drumId && <p role="alert" className="mt-1 text-xs font-medium text-red-700">{err.drumId}</p>}
      </fieldset>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="curingUnitId" label={t("Tank / chamber")} error={err.curingUnitId}>
          <Select id="curingUnitId" name="curingUnitId" defaultValue="">
            <option value="">{t("Choose tank / chamber")}</option>
            {units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </Select>
        </Field>
        <Field id="xlpeCompound" label={t("XLPE compound")} hint={t("Start typing and pick from the list")} error={err.xlpeCompound}>
          <Input id="xlpeCompound" name="xlpeCompound" list="compounds" autoComplete="off" value={compound} onChange={(e) => setCompound(e.target.value)} />
          <datalist id="compounds">{compounds.map((c) => <option key={c} value={c} />)}</datalist>
        </Field>
        <Field id="materialBatch" label={t("Material age / batch (optional)")} hint={t("Compound batch no. or when it was received, e.g. B-1123 or Aug-26")}>
          <Input id="materialBatch" name="materialBatch" autoComplete="off" maxLength={60} />
        </Field>
        <Field id="lotNo" label={t("Lot no")}>
          <Input id="lotNo" name="lotNo" autoComplete="off" />
        </Field>
        <Field id="curingStartAt" label={t("Start time")} error={err.curingStartAt}>
          <Input id="curingStartAt" name="curingStartAt" type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} />
        </Field>
      </div>

      {recipe && (
        <Banner tone="blue">
          {t("Approved curing time {hrs}", { hrs: fmtDuration(recipe.approvedCuringHrs) })}
          {endAt && <> · {t("Expected end {at}", { at: fmtDateTime(endAt) })} · {t("Test due {at}", { at: fmtDateTime(new Date(endAt.getTime() + recipe.waitBeforeTestHrs * 3_600_000)) })}</>}
        </Banner>
      )}
      {recipe === null && <Banner>{t("No approved recipe for this compound and product – Mukesh will be alerted")}</Banner>}

      <Field id="remarks" label={t("Remarks (optional)")}>
        <Textarea id="remarks" name="remarks" />
      </Field>

      <div className="flex flex-wrap items-center gap-3">
        <Button disabled={pending}>{pending ? t("Saving…") : t("Start curing")}</Button>
        <FormMessage state={state} />
      </div>
    </form>
  );
}
