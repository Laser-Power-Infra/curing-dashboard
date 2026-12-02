"use server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { audit } from "@/lib/audit";
import { parseDateOnly } from "@/lib/format";
import type { ActionState } from "@/components/ui/client";
import { Fail, diff, num, run, str } from "./run";
import { shiftWindow } from "@/lib/shifts";
import { getT } from "@/lib/i18n";

export async function saveReading(_: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  return run("boilerEntry", async (user) => {
    const date = parseDateOnly(str(fd, "date"));
    if (!date) throw new Fail(t("Choose the date."));
    const [shift, boiler] = await Promise.all([
      prisma.shiftDef.findFirst({ where: { id: str(fd, "shiftId"), active: true } }),
      prisma.boiler.findFirst({ where: { id: str(fd, "boilerId"), active: true } }),
    ]);
    if (!shift) throw new Fail(t("Choose the shift."));
    if (!boiler) throw new Fail(t("Choose the boiler."));
    if (shiftWindow(date, shift).start > new Date()) throw new Fail(t("This shift has not started yet."));

    // Decimal(6,2) columns: the upper limits only stop typing slips, they are not process limits.
    const data = {
      temperatureC: str(fd, "temperatureC") ? num(fd, "temperatureC", "Temperature", 0, 999) : null,
      pressureBar: str(fd, "pressureBar") ? num(fd, "pressureBar", "Pressure", 0, 999) : null,
      remarks: str(fd, "remarks") || null,
    };
    if (data.temperatureC == null && data.pressureBar == null) throw new Fail(t("Enter the temperature or the pressure."));

    const key = { boilerId_date_shiftId: { boilerId: boiler.id, date, shiftId: shift.id } };
    const old = await prisma.boilerReading.findUnique({ where: key });
    const stamp = { recordedAt: new Date(), recordedBy: user.email };
    const row = await prisma.boilerReading.upsert({
      where: key,
      update: { ...data, ...stamp },
      create: { boilerId: boiler.id, date, shiftId: shift.id, ...data, ...stamp },
    });
    await audit(
      "boiler_readings",
      row.id,
      old ? "UPDATE" : "CREATE",
      old && diff({ temperatureC: old.temperatureC && Number(old.temperatureC), pressureBar: old.pressureBar && Number(old.pressureBar), remarks: old.remarks }, data),
      user.email,
    );
    revalidatePath("/boiler");
    return t(old ? "Reading for {boiler}, {shift} shift updated." : "Reading for {boiler}, {shift} shift saved.", { boiler: boiler.name, shift: shift.name });
  });
}

/** Which water tanks a boiler heats (30-Nov point 1). Used by the "Boiler reading missed" check and the gap table. */
export async function saveBoilerTanks(_: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  return run("masters", async (user) => {
    const boiler = await prisma.boiler.findFirst({ where: { id: str(fd, "boilerId"), active: true } });
    if (!boiler) throw new Fail(t("Boiler not found."));
    const tankNos = [...new Set(fd.getAll("tankNos").map(Number).filter((n) => [1, 2, 3].includes(n)))].sort();
    await prisma.boiler.update({ where: { id: boiler.id }, data: { tankNos } });
    await audit("boilers", boiler.id, "UPDATE", { tankNos: { old: boiler.tankNos, new: tankNos } }, user.email);
    revalidatePath("/boiler");
    return tankNos.length
      ? t("{name} heats {tanks}.", { name: boiler.name, tanks: tankNos.map((n) => t("Water Tank {n}", { n })).join(", ") })
      : t("{name} heats no tank yet.", { name: boiler.name });
  });
}
