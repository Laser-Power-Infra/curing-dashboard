"use server";
// KGP HT Core Transfer Card: "Generate now" (Rev + 1) and the lorry fields logistics fills in (MD guide v1 §8, §9.4).
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { audit } from "@/lib/audit";
import { parseIstInput } from "@/lib/format";
import type { ActionState } from "@/components/ui/client";
import { generateCard } from "@/services/transfer-card";
import { getT } from "@/lib/i18n";
import { Fail, run, str } from "./run";

export async function generateCardNow(): Promise<ActionState> {
  const t = await getT();
  return run("transfer", async (user) => {
    const r = await generateCard({ by: user.email, auto: false });
    revalidatePath("/transfer-card");
    const mail = r.card!.mailStatus === "SENT" ? t("Mailed.") : r.card!.mailStatus === "SKIPPED" ? t("Not mailed: mail is not set up yet.") : t("Mail failed: {error}", { error: r.card!.mailError ?? "" });
    return `${t("Rev {rev} made.", { rev: r.card!.rev })} ${mail}`;
  });
}

export async function saveLorry(_: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  return run("transfer", async (user) => {
    const id = str(fd, "id");
    const lorryNo = str(fd, "lorryNo").toUpperCase() || null;
    const raw = str(fd, "loadingAt");
    const loadingAt = raw ? parseIstInput(raw) : null;
    if (raw && !loadingAt) throw new Fail(t("Loading time is not a valid date and time."));
    const old = await prisma.requisition.findUnique({ where: { id }, select: { lorryNo: true, loadingAt: true } });
    if (!old) throw new Fail(t("This requisition no longer exists."));
    await prisma.requisition.update({ where: { id }, data: { lorryNo, loadingAt, updatedBy: user.email } });
    await audit("requisitions", id, "UPDATE", { lorryNo: { old: old.lorryNo, new: lorryNo }, loadingAt: { old: old.loadingAt, new: loadingAt } }, user.email);
    revalidatePath(`/transfers/${id}`);
    return t("Lorry details saved.");
  });
}
