"use server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requirePerm } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { looksLikeCuringItem, runRules } from "@/services/rules";
import { istDay, parseIstInput } from "@/lib/format";
import type { ActionState } from "@/components/ui/client";
import { getT } from "@/lib/i18n";

export type DrumState = (NonNullable<ActionState> & { duplicateId?: string }) | null;

const SKEW_MS = 5 * 60_000; // phone clocks run a few minutes off

export async function createDrum(fd: FormData): Promise<DrumState> {
  const user = await requirePerm("unloadEntry");
  const t = await getT();
  const s = (k: string) => String(fd.get(k) ?? "").trim();
  const gridEntryId = s("gridEntryId");
  const drumNo = s("drumNo");
  const coreItem = s("coreItem");
  const unloadedAt = parseIstInput(s("unloadedAt"));
  const lengthM = Number(s("lengthM"));
  const line = await prisma.line.findFirst({ where: { id: s("lineId"), inScope: true, active: true } });

  const e: Record<string, string> = {};
  if (!gridEntryId) e.gridEntryId = t("Enter the Grid / ERP voucher ID");
  if (!line) e.lineId = t("Choose the line");
  if (!unloadedAt) e.unloadedAt = t("Enter the unload date and time");
  else if (unloadedAt.getTime() > Date.now() + SKEW_MS) e.unloadedAt = t("Unload time is in the future");
  if (!drumNo) e.drumNo = t("Enter the drum no");
  if (!coreItem) e.coreItem = t("Enter the core item");
  if (!(lengthM > 0 && lengthM < 1e6)) e.lengthM = t("Enter the length in metres (more than 0)");
  if (!line || !unloadedAt || Object.keys(e).length) return { ok: false, message: t("Please check the marked fields"), fieldErrors: e };

  const product = await prisma.product.findFirst({ where: { name: coreItem, active: true } });
  let drum;
  try {
    drum = await prisma.drum.create({
      data: {
        gridEntryId,
        lineId: line.id,
        unloadDate: istDay(unloadedAt),
        unloadedAt,
        unloadTimeSource: "MANUAL",
        prodOrders: s("prodOrders").split(",").map((x) => x.trim()).filter(Boolean),
        mcNo: s("mcNo") || null,
        party: s("party") || null,
        coreItem,
        productId: product?.id,
        isCuringItem: product ? product.isCuringItem : looksLikeCuringItem(coreItem),
        drumNo,
        drumSize: s("drumSize") || null,
        lengthM,
        enteredBy: user.email,
        source: "MANUAL",
        createdBy: user.email,
      },
    });
  } catch (err) {
    if ((err as { code?: string }).code !== "P2002") throw err;
    const dup = await prisma.drum.findUnique({ where: { gridEntryId }, select: { id: true } });
    return { ok: false, message: t("Grid / ERP ID {id} is already entered", { id: gridEntryId }), duplicateId: dup?.id };
  }
  await audit("drums", drum.id, "CREATE", null, user.email);
  await runRules(user.email);
  revalidatePath("/unload");
  return { ok: true, message: t("Drum {no} saved", { no: drumNo }) };
}

export async function setUnloadTime(fd: FormData): Promise<ActionState> {
  const user = await requirePerm("unloadEntry");
  const t = await getT();
  const drum = await prisma.drum.findUnique({ where: { id: String(fd.get("drumId") ?? "") } });
  if (!drum) return { ok: false, message: t("Drum not found") };
  if (drum.unloadedAt) return { ok: false, message: t("This drum already has an unload time") };
  // Only the time is asked for, so it always falls on the drum's unload date.
  const at = parseIstInput(`${drum.unloadDate.toISOString().slice(0, 10)}T${String(fd.get("time") ?? "")}`);
  if (!at) return { ok: false, message: t("Enter the unload time") };
  if (at.getTime() > Date.now() + SKEW_MS) return { ok: false, message: t("Unload time is in the future") };

  await prisma.drum.update({ where: { id: drum.id }, data: { unloadedAt: at, unloadTimeSource: "MANUAL", updatedBy: user.email } });
  await audit(
    "drums",
    drum.id,
    "UPDATE",
    { unloadedAt: { old: null, new: at }, unloadTimeSource: { old: drum.unloadTimeSource, new: "MANUAL" } },
    user.email,
  );
  await runRules(user.email);
  revalidatePath("/unload");
  return { ok: true, message: t("Saved") };
}
